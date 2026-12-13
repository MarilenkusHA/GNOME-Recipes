#!/usr/bin/env python3
"""Source integration guards; not a substitute for on-device Android UI tests."""
from pathlib import Path
import unittest

ROOT=Path(__file__).resolve().parents[1]
JAVA=ROOT/"app/src/main/java/home/gnome/chef"
MAIN=(JAVA/"MainActivity.java").read_text(encoding="utf-8")
TIMERS=(JAVA/"ChefTimers.java").read_text(encoding="utf-8")
HISTORY=(JAVA/"TimerHistory.java").read_text(encoding="utf-8")
PAGE=MAIN.split("private TimersPageRules.Entry timerPageEntry(",1)[1]

class TimersPageIntegration(unittest.TestCase):
    def test_single_clock_and_alarm(self):
        self.assertIn("new PhotoTimerView(MainActivity.this",PAGE)
        self.assertIn("timers.acknowledge(key)",PAGE)
        self.assertIn("timers.togglePause(key)",PAGE)
        self.assertNotIn("MediaPlayer",PAGE)
        self.assertNotIn("TimerAlarm.schedule",PAGE)
        self.assertNotIn("new CountDownTimer",PAGE)
        ack=TIMERS.split("void acknowledge(String key)",1)[1].split("void start(",1)[0]
        self.assertIn("TimerHistory.record(preferences,edit,key)",ack)
        self.assertIn("TimerAlarm.cancel(context,key)",ack)
        self.assertLess(ack.index("TimerHistory.record"),ack.index("edit.apply()"))

    def test_history_clear_preserves_session_and_timers(self):
        clear=HISTORY.split("static void clear(SharedPreferences prefs)",1)[1]
        self.assertIn("edit.remove(PREFIX+record.id)",clear)
        self.assertNotIn("edit.clear()",clear)
        self.assertNotIn("timers.remove(",clear)
        self.assertNotIn('edit.remove("timer:end:',clear)
        self.assertNotIn('edit.remove("timer:acknowledged:',clear)
        self.assertNotIn('edit.remove("step:',clear)
        self.assertNotIn('edit.remove("cooking:',clear)
        self.assertIn("TimerHistory.clear(prefs)",PAGE)
        self.assertIn("RECORDED+key",HISTORY)

    def test_incremental_refresh_and_empty_state(self):
        self.assertIn("TimersPageRules.pending(entries)",PAGE)
        self.assertIn("active.indexOfChild(card.frame)!=i",PAGE)
        self.assertIn("card.update(entry)",PAGE)
        self.assertIn("clocks.add(refresh[0])",PAGE)
        self.assertNotIn("render();",PAGE)
        self.assertIn("target.scrollTo(0,y)",PAGE)
        self.assertIn("ordered.isEmpty()?View.VISIBLE:View.GONE",PAGE)
        self.assertNotIn("collapseTimers",MAIN)
        self.assertNotIn("private void timerCard(",MAIN)

    def test_route_safety_and_independent_timer(self):
        self.assertIn('openTimerDestination(key,run)',PAGE)
        route=MAIN.split("private CookingPanelRules.Destination timerRoute(",1)[1].split("private JSONArray localArray",1)[0]
        self.assertIn('savedCookingAvailable(recipe)',route)
        self.assertIn('isStepVisible(recipe,stepOf(key))',route)
        self.assertIn('TimerAlarm.valid(prefs,key,run)',route)
        self.assertIn('focusStep=prefs.getString("cooking:focus","")',route)
        self.assertIn('activateCooking(owner)',route)
        self.assertIn('CookingSessions.route(cookingSessions.state(),key,recipe!=null,ready)',route)
        store=(JAVA/"CookingSessions.java").read_text(encoding="utf-8")
        self.assertIn('CookingPanelRules.timer(sessionId(p,owner),string(p.get("timer:session:"+timer),"")',store)
        self.assertNotIn('focusStep=stepOf(key)',route)
        self.assertNotIn('acknowledge(',route)
        self.assertNotIn('timers.start(',route)
        self.assertIn('timers.start("manual-"+UUID.randomUUID()',PAGE)
        self.assertIn('label.isEmpty()?"Кухонный таймер":label,-1,millis',PAGE)
        self.assertNotIn('putInt("cooking:recipe"',PAGE)

if __name__=="__main__":
    unittest.main(verbosity=2)
