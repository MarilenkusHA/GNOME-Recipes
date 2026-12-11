"""Notify subscribed Android devices only when new public recipes are published."""
import argparse
import json
import os
import re
import subprocess
import sys
import urllib.request
from urllib.error import HTTPError

def read_book(ref):
    if not re.fullmatch(r"[0-9a-f]{40}",ref):
        raise ValueError("Invalid source revision")
    return json.loads(subprocess.check_output(["git","show",ref+":data.json"]))

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument("old_ref")
    parser.add_argument("new_ref")
    args=parser.parse_args()
    before={r["id"] for r in read_book(args.old_ref)}
    new=[r for r in read_book(args.new_ref) if r["id"] not in before]
    if not new:
        print("No new recipes; no push.")
        return
    config=os.environ.get("CHEF_FIREBASE_SERVICE_ACCOUNT","")
    if not config:
        print("FCM sender not configured; no remote notification sent.")
        return
    from google.oauth2 import service_account
    from google.auth.transport.requests import Request
    info=json.loads(config)
    project=info.get("project_id","")
    if not re.fullmatch(r"[a-z0-9][a-z0-9-]{3,62}",project):
        raise ValueError("Invalid Firebase project ID")
    creds=service_account.Credentials.from_service_account_info(info,scopes=["https://www.googleapis.com/auth/firebase.messaging"])
    creds.refresh(Request())
    for recipe in new:
        rid=recipe["id"]; title=recipe["title"]
        if type(rid) is not int or not 1<=rid<1000 or not isinstance(title,str) or not 1<=len(title)<=200:
            raise ValueError("Invalid public recipe notification")
        payload={"message":{"topic":"gnome-chef-recipes-v1","data":{"type":"new_recipe","recipeId":str(rid),"title":title},"android":{"priority":"HIGH","ttl":"86400s"}}}
        req=urllib.request.Request("https://fcm.googleapis.com/v1/projects/"+project+"/messages:send",data=json.dumps(payload,ensure_ascii=False).encode(),headers={"Authorization":"Bearer "+creds.token,"Content-Type":"application/json"},method="POST")
        try:
            with urllib.request.urlopen(req,timeout=25) as result:
                if result.status!=200:raise RuntimeError("FCM request rejected")
        except HTTPError as exc:
            raise RuntimeError("FCM request rejected, HTTP "+str(exc.code)) from None
        print("FCM accepted recipe "+str(rid))

if __name__=="__main__":
    try: main()
    except Exception as exc:
        # Never echo credential or token content.
        print("Push failed: "+type(exc).__name__,file=sys.stderr)
        sys.exit(1)
