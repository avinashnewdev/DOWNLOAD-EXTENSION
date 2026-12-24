import io
import inspect
import pathlib
import struct
import sys
import unittest
from unittest.mock import patch

sys.path.insert(0, str(pathlib.Path(__file__).resolve().parents[1]))
import host


class NativeHostTests(unittest.TestCase):
    def test_accepts_public_http_urls_without_credentials(self):
        self.assertTrue(host.is_public_http_url("https://1.1.1.1/master.m3u8"))
        self.assertTrue(host.is_public_http_url("http://8.8.8.8/file.mp4"))

    def test_rejects_local_and_private_addresses(self):
        for url in (
            "http://127.0.0.1/master.m3u8",
            "http://192.168.1.10/file.mp4",
            "http://10.0.0.2/file.mp4",
            "http://localhost/file.mp4",
            "http://169.254.1.2/file.mp4",
        ):
            self.assertFalse(host.is_public_http_url(url), url)

    def test_rejects_credentials_and_non_http_schemes(self):
        self.assertFalse(host.is_public_http_url("https://u:p@1.1.1.1/a.m3u8"))
        self.assertFalse(host.is_public_http_url("file:///etc/passwd"))
        self.assertFalse(host.is_public_http_url("ftp://8.8.8.8/file"))

    def test_rejects_encrypted_hls(self):
        with patch.object(host, "fetch_manifest", return_value="#EXTM3U\n#EXT-X-KEY:METHOD=AES-128,URI=\"key\""):
            with self.assertRaisesRegex(ValueError, "Encrypted HLS"):
                host.verify_unencrypted_manifest("https://1.1.1.1/a.m3u8", "hls")

    def test_rejects_protected_dash(self):
        with patch.object(host, "fetch_manifest", return_value='<MPD><ContentProtection/></MPD>'):
            with self.assertRaisesRegex(ValueError, "Protected DASH"):
                host.verify_unencrypted_manifest("https://1.1.1.1/a.mpd", "dash")

    def test_accepts_unencrypted_manifest(self):
        with patch.object(host, "fetch_manifest", return_value="#EXTM3U\n#EXTINF:5,\nsegment.ts"):
            self.assertIn("#EXTM3U", host.verify_unencrypted_manifest("https://1.1.1.1/a.m3u8", "hls"))

    def test_muxer_rechecks_hls_subtitle_manifest(self):
        with patch.object(host, "is_public_http_url", return_value=True), \
             patch.object(host, "verify_unencrypted_manifest") as verify, \
             patch.object(host, "choose_output", return_value=""):
            with self.assertRaisesRegex(RuntimeError, "Save operation was cancelled"):
                host.mux_stream({
                    "kind": "hls",
                    "manifestUrl": "https://1.1.1.1/master.m3u8",
                    "variantUrl": "https://1.1.1.1/master.m3u8",
                    "subtitleUrl": "https://8.8.8.8/subtitles/en.m3u8",
                    "mediaType": "video",
                    "suggestedName": "video.mp4"
                }, io.BytesIO())
        self.assertIn(
            ( "https://8.8.8.8/subtitles/en.m3u8", "hls" ),
            [call.args for call in verify.call_args_list]
        )

    def test_muxer_maps_hls_subtitle_input_and_uses_mov_text(self):
        class Process:
            stdout = []
            def wait(self, timeout=None):
                return 0

        with patch.object(host, "is_public_http_url", return_value=True), \
             patch.object(host, "verify_unencrypted_manifest"), \
             patch.object(host, "choose_output", return_value="C:/temp/video.mp4"), \
             patch.object(host, "ffmpeg_path", return_value="ffmpeg.exe"), \
             patch.object(host.subprocess, "Popen", return_value=Process()) as popen:
            result = host.mux_stream({
                "kind": "hls",
                "manifestUrl": "https://1.1.1.1/master.m3u8",
                "variantUrl": "https://1.1.1.1/video.m3u8",
                "audioUrl": "https://8.8.8.8/audio/en.m3u8",
                "subtitleUrl": "https://9.9.9.9/subtitles/en.m3u8",
                "mediaType": "video",
                "suggestedName": "video.mp4"
            }, io.BytesIO())

        args = popen.call_args.args[0]
        self.assertIn("2:s:0?", args)
        self.assertIn("mov_text", args)
        self.assertEqual(args.count("-i"), 3)
        self.assertFalse(popen.call_args.kwargs["shell"])
        self.assertEqual(result["type"], "complete")

    def test_audio_only_mux_maps_audio_without_video(self):
        class Process:
            stdout = []
            def wait(self, timeout=None):
                return 0

        with patch.object(host, "is_public_http_url", return_value=True), \
             patch.object(host, "verify_unencrypted_manifest"), \
             patch.object(host, "choose_output", return_value="C:/temp/audio.m4a"), \
             patch.object(host, "ffmpeg_path", return_value="ffmpeg.exe"), \
             patch.object(host.subprocess, "Popen", return_value=Process()) as popen:
            host.mux_stream({
                "kind": "hls",
                "manifestUrl": "https://1.1.1.1/audio.m3u8",
                "variantUrl": "https://1.1.1.1/audio.m3u8",
                "mediaType": "audio",
                "suggestedName": "audio.m4a"
            }, io.BytesIO())

        args = popen.call_args.args[0]
        self.assertIn("0:a:0?", args)
        self.assertNotIn("0:v:0?", args)

    def test_ffmpeg_is_invoked_without_shell(self):
        source = inspect.getsource(host.mux_stream)
        self.assertIn("shell=False", source)

    def test_native_message_framing(self):
        payload = b'{"action":"test"}'
        frame = io.BytesIO(struct.pack("<I", len(payload)) + payload)
        self.assertEqual(host.read_message(frame), {"action": "test"})


if __name__ == "__main__":
    unittest.main()
