"""Run once per minute on a trusted host with ADC and a dedicated DB login."""
import os


def message(row):
    delivery, _, token = row
    return {"message": {"token": token, "android": {"priority": "high", "ttl": "300s"},
                        "data": {"type": "chef_inbox", "delivery": str(delivery)}}}


def drain(db, post, project):
    for _ in range(50):
        row = db.execute("select * from chef_private.claim_push()").fetchone()
        if not row:
            return
        response = post(f"https://fcm.googleapis.com/v1/projects/{project}/messages:send",
                        json=message(row), timeout=10)
        invalid = response.status_code == 404 and any(
            x.get("errorCode") == "UNREGISTERED"
            for x in response.json().get("error", {}).get("details", []))
        if response.ok or invalid:
            db.execute("select chef_private.finish_push(%s,%s,%s,%s)", (*row, invalid))
        elif response.status_code in (401, 403, 429):
            raise RuntimeError("FCM authorization or quota failure")


if __name__ == "__main__":
    import google.auth
    from google.auth.transport.requests import AuthorizedSession
    import psycopg
    credentials, project_id = google.auth.default(
        scopes=["https://www.googleapis.com/auth/firebase.messaging"])
    if not project_id or project_id != os.environ["CHEF_FCM_PROJECT"]:
        raise RuntimeError("Check isolated Firebase project")
    with psycopg.connect(os.environ["CHEF_PUSH_DSN"], autocommit=True) as conn:
        drain(conn, AuthorizedSession(credentials).post, project_id)
