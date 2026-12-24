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

    def test_ffmpeg_is_invoked_without_shell(self):
        source = inspect.getsource(host.mux_stream)
        self.assertIn("shell=False", source)

    def test_native_message_framing(self):
        payload = b'{"action":"test"}'
        frame = io.BytesIO(struct.pack("<I", len(payload)) + payload)
        self.assertEqual(host.read_message(frame), {"action": "test"})


if __name__ == "__main__":
    unittest.main()
