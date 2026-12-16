"""Check the real Android entry points and lifetime guards without an emulator."""
from pathlib import Path
import re
import subprocess

root=Path(__file__).resolve().parents[2]
src=Path("chef-android/app/src/main/java/home/gnome/chef")
pin="7cb592835c7cc4e795bd672579f93704dede0b5c"
activity=(root/src/"MainActivity.java").read_text()

def base(path):
    return subprocess.check_output(["git","show",f"{pin}:{path}"],cwd=root,text=True)

def method(code,name):
    start=re.search(r"^    (?:@Override )?(?:private|protected) [^\n]*?\b"+name+r"\([^\n]*\)\s*\{",code,re.M)
    assert start,name
    first=code[start.start():code.find("\n",start.end())]
    if first.count("{")==first.count("}"): return first
    end=re.search(r"^    }",code[start.end():],re.M)
    assert end,name
    return code[start.start():start.end()+end.end()]

old=base(src/"MainActivity.java")
assert 'addBookSyncControls' not in activity
assert 'Проверено:' not in activity
assert activity.count('↻ Обновить книгу')==1
for name in ("showHome","showHome11","homeDivider","home11Settings","masterHomeHeader11","masterNavigation",
             "startBookPolling","stopBookPolling","releaseBookPollingResources","onResume","onPause","profileAbout11"):
    assert method(activity,name)==method(old,name),name
assert 'home11Art("decor/footer_divider",homeWidth())' in method(activity,"showHome11")
for name in ("RecipeSync.java","BookRefreshPolicy.java","ChefUpdates.java","FamilyCloud.java","ChefPush.java"):
    assert (root/src/name).read_text()==base(src/name),name

settings=method(activity,"profileSettings11")
assert 'profileSetting("catalog","Обновление книги"' in settings
assert 'dialog.dismiss();showBookSyncSettings()' in settings
assert 'dialog.dismiss();ChefUpdates.check(this,true)' in settings
inline=re.search(r'profileSetting\("catalog","Обновление книги".*?this::showBookSyncSettings\)',activity)
assert inline
assert activity.count('profileSetting("catalog","Обновление книги"')==2

dialog=activity[activity.index('    private final class BookSyncDialog'):activity.index('    private boolean bookRefreshScreen')]
assert 'reviewDialog(content,true)' in dialog and 'AlertDialog' not in dialog
assert 'planDayAction("×","Закрыть",false,dialog::dismiss)' in dialog
assert dialog.count('art.view("decor/olive"')==2
assert 'profileAction("↻ Обновить книгу","",true,false,true' in dialog
assert 'bookSyncDialog==this&&dialog.isShowing()&&!bookChecking' in dialog
assert 'refresh.setEnabled(enabled)' in dialog
assert 'Последняя успешная проверка' in dialog and 'TimeZone.getDefault()' in dialog
assert 'if(bookSyncDialog==view)bookSyncDialog=null;' in method(activity,"showBookSyncSettings")
assert 'closeBookSyncSettings();' in method(activity,"onDestroy")
assert 'bookSyncDialog=null;' in method(activity,"closeBookSyncSettings")
status=method(activity,"updateBookSyncDialog")
assert 'view!=null&&view.dialog.isShowing()' in status and 'showReviewDialog' not in status
refresh=method(activity,"refreshBook")
assert activity.count("RecipeSync.refresh(")==1
assert refresh.index('if(bookChecking||')<refresh.index('bookChecking=true')<refresh.index('RecipeSync.refresh(')
assert 'bookChecking=false;' in refresh and 'if(success)prefs.edit().putLong("book:lastSuccessfulCheck"' in refresh
assert "Toast" not in refresh and "showBookSyncSettings" not in refresh
guard="if(foreground&&hasWindowFocus()&&!(getCurrentFocus() instanceof EditText)&&bookRefreshScreen()){"
assert refresh[refresh.index(guard):]==method(old,"refreshBook")[method(old,"refreshBook").index(guard):]
print("Book sync settings placement, decorative home footer, existing sync and dialog lifecycle: PASS")
