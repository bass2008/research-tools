from __future__ import annotations

from typing import Literal

from fastapi import Request

HEADER = "x-arcana-client"
# the app's WebView (mobile/src/components/WebPage.tsx) marks its user agent; its own calls send the header, and the BFF
# adds it for the window's requests (web/lib/inApp.ts clientKindOf decides the same way)
APP_AGENT = "ArcanaSenseApp/"

ClientKind = Literal["site", "app"]


def client_kind(request: Request) -> ClientKind:
    """The one place the api decides whom it serves (docs/schema.md «Визиты сайта и приложения»)."""
    if request.headers.get(HEADER, "").strip().lower() == "mobile" or APP_AGENT in request.headers.get("user-agent", ""):
        return "app"
    return "site"
