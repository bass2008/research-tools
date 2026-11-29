import json
import os
import sys
import urllib.request

# Matches RECOVERY_DAYS in api/app/account_deletion.py: a letter must not outlive the account's purge.
days = int(sys.argv[1]) if len(sys.argv) > 1 else 30
bucket = os.environ.get("S3_MAIL_BUCKET", "arcana-mail")
url = f"https://api.cloudflare.com/client/v4/accounts/{os.environ['CF_ACCOUNT_ID']}/r2/buckets/{bucket}/lifecycle"
headers = {"Authorization": f"Bearer {os.environ['CF_API_TOKEN']}", "Content-Type": "application/json"}


def call(method: str, body: dict | None = None) -> dict:
    data = json.dumps(body).encode() if body is not None else None
    with urllib.request.urlopen(urllib.request.Request(url, data=data, headers=headers, method=method)) as response:
        reply = json.load(response)
    if not reply.get("success"):
        raise SystemExit(f"{method} {bucket}: {reply.get('errors')}")
    return reply


call("PUT", {"rules": [{
    "id": f"delete-after-{days}-days",
    "enabled": True,
    "conditions": {"prefix": ""},
    "deleteObjectsTransition": {"condition": {"type": "Age", "maxAge": days * 86400}},
}]})
for rule in call("GET")["result"]["rules"]:
    print(f"{bucket}: {rule['id']}, {rule['deleteObjectsTransition']['condition']['maxAge'] // 86400} дней")
