# The VK ID stand-in of the e2e stand: the two server calls of api/app/vk_id.py, with VK's answers and
# error format (200 + {"error", "error_description", "state"}, checked against id.vk.ru 22.11.2026).
# The browser half lives in the tests: they intercept id.vk.ru/authorize and put the person and the
# PKCE challenge into the code, so the stand-in keeps no state.
import base64
import hashlib
import json
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import parse_qs


def unpack(value: str, prefix: str) -> dict | None:
    if not value.startswith(prefix):
        return None
    try:
        return json.loads(base64.urlsafe_b64decode(value[len(prefix):] + "=" * (-len(value) % 4)))
    except ValueError:
        return None


def pack(data: dict, prefix: str) -> str:
    return prefix + base64.urlsafe_b64encode(json.dumps(data).encode()).decode().rstrip("=")


def error(code: str, description: str, state: str = "") -> dict:
    return {"error": code, "error_description": description, "state": state}


def token(form: dict) -> dict:
    state = form.get("state", "")
    code = unpack(form.get("code", ""), "e2e.")
    if code is None:
        return error("invalid_grant", "invalid code", state)
    if not form.get("device_id"):
        return error("invalid_request", "invalid device id provided", state)
    verifier = form.get("code_verifier", "").encode()
    if base64.urlsafe_b64encode(hashlib.sha256(verifier).digest()).decode().rstrip("=") != code["challenge"]:
        return error("invalid_request", "invalid code_challenge", state)
    person = code["person"]
    return {"access_token": pack(person, "e2e-at."), "refresh_token": "e2e-rt", "id_token": "e2e-it",
            "token_type": "Bearer", "expires_in": 3600, "user_id": int(person["user_id"]), "state": state,
            "scope": "vkid.personal_info email"}


def user_info(form: dict) -> dict:
    person = unpack(form.get("access_token", ""), "e2e-at.")
    return {"user": person} if person else error("invalid_token", "access_token is missing or invalid")


class Handler(BaseHTTPRequestHandler):
    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        form = {k: v[0] for k, v in parse_qs(self.rfile.read(length).decode()).items()}
        routes = {"/oauth2/auth": token, "/oauth2/user_info": user_info}
        handler = routes.get(self.path.split("?")[0])
        body = json.dumps(handler(form) if handler else {"error": "not_found"}).encode()
        self.send_response(200 if handler else 404)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self.send_response(200 if self.path == "/health" else 404)
        self.end_headers()

    def log_message(self, *args):
        pass


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", int(sys.argv[1]) if len(sys.argv) > 1 else 8099), Handler).serve_forever()
