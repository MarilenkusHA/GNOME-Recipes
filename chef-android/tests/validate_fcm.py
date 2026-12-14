"""Validate FCM server authorization without delivering a notification."""
import json
import os
import sys
import urllib.request
from urllib.error import HTTPError

def main():
    from google.oauth2 import service_account
    from google.auth.transport.requests import Request
    info=json.loads(os.environ["CHEF_FIREBASE_SERVICE_ACCOUNT"])
    if info.get("project_id")!="gnome-chef" or info.get("client_email")!="gnome-chef-push@gnome-chef.iam.gserviceaccount.com":
        raise ValueError("Unexpected service account")
    creds=service_account.Credentials.from_service_account_info(info,scopes=["https://www.googleapis.com/auth/firebase.messaging"])
    creds.refresh(Request())
    payload={"validate_only":True,"message":{"topic":"gnome-chef-recipes-v1","data":{"type":"new_recipe","recipeId":"11","title":"Проверка GNOME CHEF"},"android":{"priority":"HIGH","ttl":"86400s"}}}
    request=urllib.request.Request("https://fcm.googleapis.com/v1/projects/gnome-chef/messages:send",data=json.dumps(payload,ensure_ascii=False).encode(),headers={"Authorization":"Bearer "+creds.token,"Content-Type":"application/json"},method="POST")
    try:
        with urllib.request.urlopen(request,timeout=25) as result:
            if result.status!=200:raise RuntimeError("FCM validation rejected")
    except HTTPError as exc:
        print("FCM validation failed: HTTP "+str(exc.code),file=sys.stderr)
        return 1
    print("FCM validate_only accepted: server authorization verified; no notification sent.")
    return 0

if __name__=="__main__":
    try: sys.exit(main())
    except Exception as exc:
        print("FCM validation failed: "+type(exc).__name__,file=sys.stderr)
        sys.exit(1)
