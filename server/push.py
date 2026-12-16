"""One bounded personal FCM batch. Never log DSNs, recipients or provider bodies."""
import os
import re
import sys
import time

# Dedicated session-mode connection only. A second host must not overlap a batch.
LOCK = 871209001


class WorkerError(Exception):
    """Only fixed, non-sensitive diagnostic strings are allowed."""


def message(row):
    delivery, _, token, _, _ = row
    return {"message": {"token": token, "android": {"priority": "high", "ttl": "300s"},
                        "data": {"type": "chef_inbox", "delivery": str(delivery)}}}


def drain(db, post, project):
    deadline = time.monotonic() + 120
    for _ in range(50):
        if time.monotonic() >= deadline:
            return
        row = db.execute("select * from chef_private.claim_push_v2()").fetchone()
        if not row:
            return
        if db.execute("select chef_private.confirm_push_v2(%s,%s,%s,%s,%s)", row).fetchone() != (True,):
            continue
        response = post(f"https://fcm.googleapis.com/v1/projects/{project}/messages:send",
                        json=message(row), timeout=10, allow_redirects=False)
        status = response.status_code
        if status == 200:
            name = response.json().get("name")
            if not isinstance(name, str) or not re.fullmatch(
                    r"projects/" + re.escape(project) + r"/messages/[^/\s]+", name):
                raise WorkerError("FCM receipt missing")
            invalid = False
        elif status == 404 and any(
                x.get("@type") == "type.googleapis.com/google.firebase.fcm.v1.FcmError"
                and x.get("errorCode") == "UNREGISTERED"
                for x in response.json().get("error", {}).get("details", [])):
            invalid = True
        else:
            # claim_push already scheduled a bounded retry. Never acknowledge a failure.
            if status in (401, 403):
                raise WorkerError("FCM authorization failed")
            if status == 429 or status >= 500:
                raise WorkerError("FCM temporarily unavailable")
            raise WorkerError("FCM rejected request")
        db.execute("select chef_private.finish_push_v2(%s,%s,%s,%s,%s,%s)", (*row, invalid))


def run_batch(db, post, project):
    if not db.execute("select pg_catalog.pg_try_advisory_lock(%s)", (LOCK,)).fetchone()[0]:
        print("Queue already being processed")
        return
    try:
        drain(db, post, project)
    finally:
        db.execute("select pg_catalog.pg_advisory_unlock(%s)", (LOCK,))
    print("Queue processing finished")


def rehearse(db):
    """Check current RPC signatures and session locking without retaining claims."""
    import uuid
    with db.transaction(force_rollback=True):
        if not db.execute("select pg_catalog.pg_try_advisory_xact_lock(%s)", (LOCK,)).fetchone()[0]:
            raise WorkerError("Queue busy during rehearsal")
        db.execute("select count(*) from chef_private.claim_push_v2()").fetchone()
        empty = (uuid.uuid4(), uuid.uuid4(), "", uuid.uuid4(), uuid.uuid4())
        if db.execute("select chef_private.confirm_push_v2(%s,%s,%s,%s,%s)", empty).fetchone() != (False,):
            raise WorkerError("Unexpected rehearsal confirmation")
        if db.execute("select chef_private.finish_push_v2(%s,%s,%s,%s,%s,false)", empty).fetchone() != (False,):
            raise WorkerError("Unexpected rehearsal finish")
    print("Queue RPC rehearsal PASS: rolled back, no FCM messages")


def connection_options(raw, parse):
    if not raw or raw != raw.strip() or not raw.startswith(("postgres://", "postgresql://")):
        raise WorkerError("CHECK URI format or whitespace")
    if raw.count("@") != 1 or re.search(r"%(?![0-9A-Fa-f]{2})", raw):
        raise WorkerError("CHECK password URI encoding")
    params = parse(raw)
    checks = {
        "role/project": params.get("user") == "chef_push_worker.xekbzeeiohkuboxveezn",
        "session port": params.get("port","5432") == "5432",
        "pooler region": re.fullmatch(r"aws-[0-9]+-eu-west-1\.pooler\.supabase\.com", params.get("host","")),
        "database": params.get("dbname") == "postgres",
        "password": bool(params.get("password")),
        "options": not set(params).difference({"host","port","user","dbname","password","sslmode","sslrootcert"})
    }
    for key, ok in checks.items():
        if not ok:
            raise WorkerError("CHECK " + key)
    params.update(port=5432, sslmode="verify-full", sslrootcert=os.environ["CHEF_CA_FILE"],
                  connect_timeout=15, gssencmode="disable")
    return params


def verify(db):
    result = db.execute("""
        select current_user, session_user, rolcanlogin,
          not (rolsuper or rolcreaterole or rolcreatedb or rolreplication or rolbypassrls),
          has_schema_privilege(current_user,'chef_private','usage'),
          has_function_privilege(current_user,'chef_private.claim_push_v2()','execute'),
          has_function_privilege(current_user,'chef_private.confirm_push_v2(uuid,uuid,text,uuid,uuid)','execute'),
          has_function_privilege(current_user,'chef_private.finish_push_v2(uuid,uuid,text,uuid,uuid,boolean)','execute'),
          not exists(select from pg_auth_members where member=r.oid),
          not exists(select from pg_class where relnamespace in
             ('public'::regnamespace,'chef_private'::regnamespace,'auth'::regnamespace)
             and relkind in ('r','p','v','m') and
             (has_table_privilege(current_user,oid,'SELECT,INSERT,UPDATE,DELETE,TRUNCATE,TRIGGER,REFERENCES')
             or has_any_column_privilege(current_user,oid,'SELECT,INSERT,UPDATE,REFERENCES'))),
          not exists(select from pg_proc where pronamespace in ('public'::regnamespace,'chef_private'::regnamespace)
             and prorettype not in ('trigger'::regtype,'event_trigger'::regtype)
             and oid not in ('chef_private.claim_push_v2()'::regprocedure,
             'chef_private.confirm_push_v2(uuid,uuid,text,uuid,uuid)'::regprocedure,
             'chef_private.finish_push_v2(uuid,uuid,text,uuid,uuid,boolean)'::regprocedure)
             and has_function_privilege(current_user,oid,'EXECUTE')),
          not has_schema_privilege(current_user,'public','create')
             and not has_schema_privilege(current_user,'chef_private','create')
             and not has_database_privilege(current_user,current_database(),'create')
        from pg_roles r where rolname=current_user
    """).fetchone()
    if not result or result[:2] != ("chef_push_worker",)*2 or not all(result[2:]):
        raise WorkerError("CHECK worker identity or effective privileges")
    print("Supabase worker connection and grants PASS")


def main():
    import json
    import psycopg
    from psycopg.conninfo import conninfo_to_dict
    from google.oauth2.service_account import Credentials
    from google.auth.transport.requests import AuthorizedSession, Request
    stage = "Firebase"
    try:
        info = json.loads(os.environ["CHEF_FIREBASE_SERVICE_ACCOUNT"])
        config = json.loads(os.environ["CHEF_FIREBASE_GOOGLE_SERVICES_JSON"])
        project = info["project_id"]
        if project != "gnome-chef" or project != config["project_info"]["project_id"]:
            raise WorkerError("Firebase project mismatch")
        credentials = Credentials.from_service_account_info(
            info, scopes=["https://www.googleapis.com/auth/firebase.messaging"])
        credentials.refresh(Request())
        print("Firebase credential refresh PASS")
        stage = "URI"
        params = connection_options(os.environ["CHEF_PUSH_DSN"], conninfo_to_dict)
        print("Session URI PASS")
        stage = "connect"
        with psycopg.connect(autocommit=True, **params) as db:
            if not db.pgconn.ssl_in_use:
                raise WorkerError("TLS not established")
            print("TLS verify-full PASS")
            stage = "grants"
            verify(db)
            if os.environ.get("DELIVER") == "true":
                stage = "queue or FCM"
                with AuthorizedSession(credentials) as session:
                    run_batch(db, session.post, project)
            elif os.environ.get("REHEARSE") == "true":
                stage = "queue rehearsal"
                rehearse(db)
            else:
                print("Preflight only: no queue claims or FCM messages")
    except WorkerError as exc:
        sys.exit(str(exc))
    except Exception as exc:
        reason = "operation failed"
        for term in ("password authentication failed","tenant or user not found",
                     "certificate verify failed","does not match","could not translate",
                     "timeout","connection refused","permission denied","pool size"):
            if term in str(exc).lower():
                reason = term
                break
        sys.exit("CHECK " + stage + " / " + reason)


if __name__ == "__main__":
    main()
