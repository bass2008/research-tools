from sqlalchemy import select

from app import geo
from app.config import settings
from app.models import AppClient, User
from test_geo import KZ, US, at


def test_an_app_visit_is_its_version_sdk_ids_and_country(client, auth, db):
    owner = auth("app-visit@example.ru")
    uid = db.scalar(select(User.id).where(User.email == "app-visit@example.ru"))

    def visit(ip, **fields):
        body = {"app_version": "0.2.0 (3)", "source": "rustore", **fields}
        answer = client.post("/api/mobile/visit", json=body, headers=at(ip, owner))
        assert answer.status_code == 200, answer.text
        return answer

    assert visit(US, appmetrica_id="1234567890").headers[geo.HEADER] == "US"
    visit(US, appmetrica_id="1234567890")
    visit(KZ, appmetrica_id="1234567890")                          # another country — another row
    visit(KZ, appmetrica_id="1234567890", app_version="0.2.1 (4)")  # an update — another row
    visit(KZ)                                                      # no SDK answered
    visit(KZ, source="google", firebase_id="f00dfeed" * 4)

    rows = db.scalars(select(AppClient).where(AppClient.user_id == uid)).all()
    assert sorted((r.app_version, r.appmetrica_id or "", r.firebase_id or "", r.country) for r in rows) == [
        ("0.2.0 (3)", "", "", "KZ"), ("0.2.0 (3)", "", "f00dfeed" * 4, "KZ"), ("0.2.0 (3)", "1234567890", "", "KZ"),
        ("0.2.0 (3)", "1234567890", "", "US"), ("0.2.1 (4)", "1234567890", "", "KZ")]

    admin = auth(settings.admins[0])
    apps = client.get(f"/api/admin/users/{uid}/visits", headers=admin).json()["apps"]
    assert len(apps) == 5 and {a["source"] for a in apps} == {"rustore", "google"}
    assert [a["last_seen_at"] for a in apps] == sorted((a["last_seen_at"] for a in apps), reverse=True)
    details = client.get(f"/api/admin/users/{uid}/details", headers=admin).json()["visits"]
    assert details["app_versions"] == ["0.2.0 (3)", "0.2.1 (4)"]


def test_an_app_visit_takes_only_a_signed_in_person_and_plain_values(client, auth):
    assert client.post("/api/mobile/visit", json={"app_version": "0.2.0", "source": "rustore"}).status_code == 401
    owner = auth("app-visit-bad@example.ru")
    for body in ({"app_version": "0.2.0", "source": "appstore"}, {"app_version": "", "source": "rustore"},
                 {"app_version": "0.2.0", "source": "rustore", "appmetrica_id": "<script>"},
                 {"app_version": "1" * 40, "source": "rustore"}):
        assert client.post("/api/mobile/visit", json=body, headers=owner).status_code == 422, body


def test_the_mobile_tab_lists_app_visits_of_every_account_with_its_login(client, auth):
    first, second = auth("app-tab-one@example.ru"), auth("app-tab-two@example.ru")
    client.post("/api/mobile/visit", json={"app_version": "0.2.0 (3)", "source": "rustore"}, headers=at(US, first))
    client.post("/api/mobile/visit", json={"app_version": "0.2.0 (3)", "source": "google", "firebase_id": "abc"},
                headers=at(KZ, second))
    admin = auth(settings.admins[0])
    page = client.get("/api/admin/app-visits?page=1&page_size=1", headers=admin).json()
    assert page["total"] == 2 and len(page["items"]) == 1
    assert page["items"][0]["user"]["email"] == "app-tab-two@example.ru" and page["items"][0]["firebase_id"] == "abc"
    rest = client.get("/api/admin/app-visits?page=2&page_size=1", headers=admin).json()["items"]
    assert [i["user"]["email"] for i in rest] == ["app-tab-one@example.ru"]
    assert client.get("/api/admin/app-visits", headers=first).status_code == 404
