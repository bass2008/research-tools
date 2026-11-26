# The Google stand-in of the e2e stand: the one server call of api/app/google_sign_in.py — the public keys
# that sign ID tokens (GOOGLE_CERTS_URL). The browser half lives in the tests: they replace
# accounts.google.com/gsi/client and sign the credential with the key below (e2e/test_google_sign_in.py).
# The key is derived from SEED, so the stand-in needs only the standard library.
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

SEED = int.from_bytes(b"arcana-e2e-google-stand-in-key-1", "big") % (2 ** 255)
KID = "e2e"
PUBLIC = """-----BEGIN PUBLIC KEY-----
MFkwEwYHKoZIzj0CAQYIKoZIzj0DAQcDQgAE4m5WMhWWgaTO1HXLAzw/SeOqXvoa
MQsCvYPF5YZ39w/Oab3JUqTICICiASRj6RM8UOp8wtdmj73HXXa5LnUE4w==
-----END PUBLIC KEY-----
"""


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        found = self.path.split("?")[0] == "/oauth2/v1/certs"
        body = json.dumps({KID: PUBLIC} if found else {"error": "not_found"}).encode()
        self.send_response(200 if found else 404)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *_):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(sys.argv[1]) if len(sys.argv) > 1 else 8098), Handler).serve_forever()
