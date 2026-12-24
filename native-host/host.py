import ipaddress
import json
import os
import re
import shutil
import socket
import struct
import subprocess
import sys
import urllib.parse
import urllib.request
from pathlib import Path

MAX_MESSAGE = 8 * 1024 * 1024
MAX_MANIFEST = 5 * 1024 * 1024


def read_message(stream):
    header = stream.read(4)
    if not header:
        return None
    if len(header) != 4:
        raise ValueError("Incomplete native messaging header.")
    size = struct.unpack("<I", header)[0]
    if size <= 0 or size > MAX_MESSAGE:
        raise ValueError("Native message size is invalid.")
    payload = stream.read(size)
    if len(payload) != size:
        raise ValueError("Incomplete native messaging payload.")
    return json.loads(payload.decode("utf-8"))


def send_message(stream, payload):
    encoded = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    stream.write(struct.pack("<I", len(encoded)))
    stream.write(encoded)
    stream.flush()


def is_public_http_url(value):
    try:
        parsed = urllib.parse.urlsplit(str(value))
        if parsed.scheme not in ("http", "https"):
            return False
        if not parsed.hostname or parsed.username or parsed.password:
            return False
        if parsed.port and not (1 <= parsed.port <= 65535):
            return False
        host = parsed.hostname.rstrip(".").lower()
        if host in ("localhost", "localhost.localdomain") or host.endswith(".local"):
            return False
        try:
            addresses = [ipaddress.ip_address(host)]
        except ValueError:
            addresses = []
            for info in socket.getaddrinfo(host, parsed.port or (443 if parsed.scheme == "https" else 80)):
                addresses.append(ipaddress.ip_address(info[4][0]))
        return bool(addresses) and all(address.is_global for address in addresses)
    except (ValueError, OSError, socket.gaierror):
        return False


class SafeRedirectHandler(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, request, response, code, message, headers, new_url):
        if not is_public_http_url(new_url):
            raise ValueError("Manifest redirected to a non-public or unsupported address.")
        return super().redirect_request(request, response, code, message, headers, new_url)


def fetch_manifest(url):
    if not is_public_http_url(url):
        raise ValueError("Only public HTTP/HTTPS manifest URLs are accepted.")
    opener = urllib.request.build_opener(SafeRedirectHandler())
    request = urllib.request.Request(url, headers={"User-Agent": "AVD-Media-Downloader/2.0"})
    with opener.open(request, timeout=20) as response:
        final_url = response.geturl()
        if not is_public_http_url(final_url):
            raise ValueError("Final manifest URL is not public HTTP/HTTPS.")
        data = response.read(MAX_MANIFEST + 1)
        if len(data) > MAX_MANIFEST:
            raise ValueError("Manifest exceeds the 5 MB safety limit.")
        return data.decode("utf-8", errors="replace")


def verify_unencrypted_manifest(url, kind):
    text = fetch_manifest(url)
    if kind == "hls":
        if re.search(r"#EXT-X-SESSION-KEY\b", text, re.I):
            raise ValueError("Encrypted HLS sessions are not supported.")
        for line in text.splitlines():
            if line.strip().upper().startswith("#EXT-X-KEY:"):
                method = re.search(r"METHOD\s*=\s*([^,]+)", line, re.I)
                if method and method.group(1).strip().strip('"').upper() != "NONE":
                    raise ValueError("Encrypted HLS streams are not supported.")
    elif kind == "dash":
        if re.search(r"<ContentProtection\b|urn:mpeg:dash:mp4protection|urn:uuid:[0-9a-f-]{32,36}", text, re.I):
            raise ValueError("Protected DASH content is not supported.")
    else:
        raise ValueError("Unknown stream type.")
    return text


def choose_output(suggested_name):
    try:
        import tkinter as tk
        from tkinter import filedialog
        root = tk.Tk()
        root.withdraw()
        root.attributes("-topmost", True)
        output = filedialog.asksaveasfilename(
            title="Save AVD media",
            initialfile=Path(suggested_name or "AVD-media.mp4").name,
            defaultextension=Path(suggested_name or "AVD-media.mp4").suffix or ".mp4",
            filetypes=[("M4A audio", "*.m4a"), ("MP4 audio/video", "*.mp4"), ("All files", "*.*")]
        )
        root.destroy()
        return output
    except Exception as exc:
        raise RuntimeError("Could not open Save As dialog: " + str(exc))


def ffmpeg_path():
    override = os.environ.get("AVD_FFMPEG_PATH", "").strip()
    if override and Path(override).is_file():
        return override
    found = shutil.which("ffmpeg")
    if found:
        return found
    raise RuntimeError("FFmpeg was not found. Install FFmpeg or set AVD_FFMPEG_PATH.")


def mux_stream(message, output_stream):
    kind = str(message.get("kind", ""))
    manifest_url = str(message.get("manifestUrl", ""))
    variant_url = str(message.get("variantUrl", manifest_url))
    audio_url = str(message.get("audioUrl", "") or "")
    subtitle_url = str(message.get("subtitleUrl", "") or "")
    media_type = str(message.get("mediaType", "video")).lower()
    if kind not in ("hls", "dash"):
        raise ValueError("Only HLS and DASH manifests are accepted.")
    if media_type not in ("audio", "video"):
        raise ValueError("Unsupported media type.")
    for url in (manifest_url, variant_url):
        if not is_public_http_url(url):
            raise ValueError("Stream URL is not a public HTTP/HTTPS URL.")

    # Re-check protection in the local helper even if the browser parser already checked it.
    verify_unencrypted_manifest(manifest_url, kind)
    if kind == "hls" and variant_url != manifest_url:
        verify_unencrypted_manifest(variant_url, "hls")
    if audio_url:
        if kind != "hls" or not is_public_http_url(audio_url):
            raise ValueError("Invalid alternate audio URL.")
        verify_unencrypted_manifest(audio_url, "hls")
    if subtitle_url:
        if kind != "hls" or not is_public_http_url(subtitle_url):
            raise ValueError("Invalid HLS subtitle playlist URL.")
        verify_unencrypted_manifest(subtitle_url, "hls")
    if media_type == "audio" and subtitle_url:
        raise ValueError("Subtitle muxing is available only for video output.")

    suggested_name = message.get(
        "suggestedName", "AVD-audio.m4a" if media_type == "audio" else "AVD-video.mp4"
    )
    output_path = choose_output(suggested_name)
    if not output_path:
        raise RuntimeError("Save operation was cancelled.")
    if Path(output_path).suffix.lower() not in (".mp4", ".m4a"):
        selected_suffix = Path(suggested_name).suffix.lower()
        output_path += selected_suffix if selected_suffix in (".mp4", ".m4a") else (
            ".m4a" if media_type == "audio" else ".mp4"
        )

    executable = ffmpeg_path()
    protocol_whitelist = "http,https,tcp,tls"
    args = [executable, "-hide_banner", "-nostdin", "-y"]

    def add_input(url):
        args.extend(["-protocol_whitelist", protocol_whitelist, "-i", url])

    main_input = variant_url if kind == "hls" else manifest_url
    add_input(main_input)

    next_input_index = 1
    audio_input_index = None
    subtitle_input_index = None
    if audio_url:
        audio_input_index = next_input_index
        next_input_index += 1
        add_input(audio_url)
    if subtitle_url:
        subtitle_input_index = next_input_index
        next_input_index += 1
        add_input(subtitle_url)

    video_track = max(0, min(int(message.get("videoTrack", 0)), 99))
    audio_track = max(0, min(int(message.get("audioTrack", 0)), 99))
    subtitle_track = int(message.get("subtitleTrack", -1))
    subtitle_track = max(-1, min(subtitle_track, 99))

    if media_type == "audio":
        if audio_input_index is not None:
            args += ["-map", str(audio_input_index) + ":a:0?"]
        else:
            args += ["-map", "0:a:" + str(audio_track) + "?"]
    else:
        if kind == "hls":
            args += ["-map", "0:v:0?"]
        else:
            args += ["-map", "0:v:" + str(video_track) + "?"]
        if audio_input_index is not None:
            args += ["-map", str(audio_input_index) + ":a:0?"]
        else:
            args += ["-map", "0:a:" + str(audio_track) + "?"]

    has_subtitles = False
    if media_type == "video":
        if subtitle_input_index is not None:
            args += ["-map", str(subtitle_input_index) + ":s:0?"]
            has_subtitles = True
        elif kind == "dash" and subtitle_track >= 0:
            args += ["-map", "0:s:" + str(subtitle_track) + "?"]
            has_subtitles = True

    args += ["-c", "copy"]
    if has_subtitles:
        args += ["-c:s", "mov_text"]
    args += [
        "-movflags", "+faststart",
        "-progress", "pipe:1", "-nostats", output_path
    ]

    process = subprocess.Popen(
        args, stdin=subprocess.DEVNULL, stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL, shell=False, text=True,
        encoding="utf-8", errors="replace"
    )
    last_time = ""
    for line in process.stdout:
        line = line.strip()
        if line.startswith("out_time="):
            last_time = line.partition("=")[2]
            send_message(output_stream, {"type": "progress", "outTime": last_time})
        elif line == "progress=end":
            send_message(output_stream, {"type": "progress", "outTime": last_time, "finished": True})

    exit_code = process.wait(timeout=60 * 60 * 8)
    if exit_code != 0:
        raise RuntimeError("FFmpeg could not mux this stream (exit code " + str(exit_code) + ").")
    return {"type": "complete", "filename": Path(output_path).name}

def handle(message, output_stream):
    if not isinstance(message, dict) or message.get("action") != "mux":
        raise ValueError("Unsupported native host action.")
    return mux_stream(message, output_stream)


def main():
    source = sys.stdin.buffer
    target = sys.stdout.buffer
    while True:
        try:
            message = read_message(source)
            if message is None:
                break
            try:
                response = handle(message, target)
                send_message(target, response)
            except Exception as exc:
                send_message(target, {"type": "error", "message": str(exc)[:500]})
        except Exception as exc:
            try:
                send_message(target, {"type": "error", "message": str(exc)[:500]})
            except Exception:
                pass
            break


if __name__ == "__main__":
    main()
