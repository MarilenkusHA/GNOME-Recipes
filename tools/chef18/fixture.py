"""Fixed synthetic identities and JWTs for isolated localhost callbacks."""
import base64
import hashlib
import hmac
import json
import os
from pathlib import Path
import subprocess
import time
import urllib.request
import uuid

def uid(label):
    return str(uuid.UUID(hashlib.md5(label.encode()).hexdigest()))

def enc(b):
    return base64.urlsafe_b64encode(b).rstrip(b"=").decode()

def token(user, session, offset=3600):
    a = enc(b'{"alg":"HS256","typ":"JWT"}')
    b = enc(json.dumps(dict(sub=user, session_id=session, role="authenticated", exp=int(time.time()) + offset)).encode())
    return f"{a}.{b}." + enc(hmac.new(os.environ["CHEF_TEST_JWT_SECRET"].encode(), f"{a}.{b}".encode(), hashlib.sha256).digest())

base = "http://127.0.0.1:" + os.environ["PGRST_SERVER_PORT"]
for i in range(120):
    try:
        with urllib.request.urlopen(base+"/", timeout=1) as res:
            if res.status == 200:
                break
    except OSError:
        time.sleep(0.25)
else:
    raise RuntimeError("local PostgREST did not become ready")
families = {}
for n in ("a", "b"):
    families[n] = subprocess.check_output(["psql", "-XAtc", f"select test.id('18{n}')"], text=True).strip()
    uuid.UUID(families[n])
users = {}
for n in ("a", "b", "outsider"):
    u, s1, s2 = uid("tz18-"+n), uid(f"session-first-{n}"), uid(f"session-second-{n}")
    users[n] = dict(id=u, token=token(u,s1), secondToken=token(u,s2), session=s1, secondSession=s2,
                    expiredToken=token(u,s1,-600), missingSessionToken=token(u,uid("absent-"+n)))
f = Path(os.environ["CHEF18_FIXTURE"])
f.touch(mode=0o600)
f.write_text(json.dumps(dict(base=base, mode=os.environ["CHEF18_MODE"], users=users, families=families)))
print(f"Ready: PostgreSQL + PostgREST, {os.environ['CHEF18_MODE']} fixture, two identically named families and distinct sessions")
