#!/usr/bin/env python3
"""TZ13 integration guards. No emulation or claims of visual acceptance."""
from pathlib import Path
import subprocess
root=Path(__file__).resolve().parents[1]
src=root/"app/src/main/java/home/gnome/chef"
main=(src/"MainActivity.java").read_text(encoding="utf-8")
view=(src/"PhotoTimerView.java").read_text(encoding="utf-8")
base=subprocess.check_output(["git","show","3250edcabc1b212912f3189ee55a558564f363c1:chef-android/app/src/main/java/home/gnome/chef/MainActivity.java"],cwd=root,text=True)
step=main.split("private void showActiveStep(",1)[1].split("private void cookingStepDetails(",1)[0]
assert 'photo.addView(panel,new FrameLayout.LayoutParams(-1,dp(panelHeight),Gravity.BOTTOM))' in step
assert 'photoStepTimer(recipe,definitions,progress)' in step
assert 'stepPhoto.addView(timer' not in step
assert 'cookStepProgress(steps.size(),index)' in step
assert 'dp(48),-1' in step and '"Озвучить шаг"' in step
assert 'timers.acknowledge(key)' in step and 'saveCookingPosition(steps,target)' in step
assert 'setDuration(175)' in step and 'areAnimatorsEnabled()' in step
panel=main.split("private FrameLayout photoStepTimer(",1)[1].split("private String clean(",1)[0]
assert 'progress.setVisibility(View.VISIBLE)' in panel and 'progress.setVisibility(View.GONE)' in panel
assert 'PhotoTimerState.select(states,preferred[0]' in panel and 'TimerAlarm.token(prefs,key)' in panel
assert 'timers.acknowledge(key)' in panel and 'timers.togglePause(key)' in panel
assert 'PhotoTimerState.time(left)' in panel and 'PhotoTimerState.longBody' in panel
assert 'new Rect(45,42,395,190)' in view and 'new Rect(50,43,702,192)' in view
assert 'digits(c,lcd' in view and 'panelButton(c' in view
assert 'new CountDownTimer' not in panel and 'TimerAlarm.schedule' not in panel
assert 'String target=timerDestination(key,run)' in main
assert 'openTimerDestination(key,TimerAlarm.token(prefs,key))' in main
assert 'private void openPageTimerRecipe(String key,String run){openTimerDestination(key,run);}' in main
assert 'CookingPanelRules.repeatAllowed' in main
assert 'if(run==null||run.isEmpty())return false;' in main
assert 'boolean fullAlarm=e!=null&&e.state<=1;' in main
assert 'copy.setMinimumHeight(dp(48))' in main
assert 'resume.setMinimumHeight' not in main
assert 'if(count>1)' in view.split('private void drawPanel(',1)[1]
assert 'Продолжить приготовление →' in main
for first,last in [('private View recipePageMasthead()','private void recipePageDivider('),('private void cookingAdvice(','private ') ]:
    if first in main and first in base:
        assert main.split(first,1)[1].split(last,1)[0]==base.split(first,1)[1].split(last,1)[0],first
for path in ['TimerAlarm.java','BellService.java','TimerHistory.java','CookingState.java','PhotoTimerState.java']:
    old=subprocess.check_output(["git","show","ac7056eea33876427376259e876c77915233ec0b:chef-android/app/src/main/java/home/gnome/chef/"+path],cwd=root)
    assert (src/path).read_bytes()==old,path
old=subprocess.check_output(["git","show","6eac32ec367606f47ee1b7462fdaaaa008de14a8:chef-android/app/src/main/java/home/gnome/chef/ChefTimers.java"],cwd=root,text=True)
new=(src/"ChefTimers.java").read_text(encoding="utf-8")
# Only start/remove may gain the session association. Compare every other method byte-for-byte.
assert old.split("void start(",1)[0]==new.split("void start(",1)[0]
assert old.split("void togglePause(",1)[1].split("void remove(",1)[0]==new.split("void togglePause(",1)[1].split("void remove(",1)[0]
assert 'CookingSessions.canStartTimer' in new and 'putString("timer:session:"+key,session)' in new
assert 'remove("timer:session:"+key)' in new
assert 'hasActiveCookingForRecipe(int id)' in main
assert 'if(resumable)' in main
print("TZ13 and TZ13.1 scoped integration guards PASS")
