#!/usr/bin/env python3
"""Source-level guard for the single navigation surface and shopping entry points."""
from pathlib import Path
import re
import unittest

ROOT = Path(__file__).resolve().parents[1]
MAIN = (ROOT / "app/src/main/java/home/gnome/chef/MainActivity.java").read_text(encoding="utf-8")


class NavigationIntegrationTest(unittest.TestCase):
    def test_only_one_navigation_attachment(self):
        self.assertNotIn("bottomNavigation(", MAIN)
        self.assertEqual(MAIN.count("add(shell,masterNavigation(),0);"), 1)
        self.assertEqual(MAIN.count("private View masterNavigation()"), 1)
        self.assertLess(MAIN.index("shell.addView(cookingFooter"), MAIN.index("add(shell,masterNavigation(),0);"))
        self.assertIn('shell.addView(scroll,new LinearLayout.LayoutParams(-1,0,1));', MAIN)

    def test_approved_layout_and_selection(self):
        menu = MAIN.split("private View masterNavigation(){", 1)[1].split("private static final", 1)[0]
        self.assertIn('String[] labels={"Главная","Рецепты","Готовим","План","Профиль"};', menu)
        self.assertIn('String[] icons={"home","recipes","cook","plan","profile"};', menu)
        self.assertIn('final int activeSection=NavigationSection.activeIndex(screen,shoppingReturnScreen);', menu)
        self.assertIn('boolean current=activeSection==i;', menu)
        self.assertNotIn('int active=', menu)
        self.assertIn('new LinearLayout.LayoutParams(dp(30),dp(30))', menu)
        self.assertIn('new LinearLayout.LayoutParams(0,-2,1)', menu)
        self.assertIn('homeText(labels[i],12,true)', menu)
        self.assertIn('case 2:openCentralCooking();break;', menu)
        central = MAIN.split("private void openCentralCooking(){", 1)[1].split("private JSONArray localArray", 1)[0]
        self.assertIn('latestCookingRecipe()', central)
        self.assertIn('List<JSONObject> processes=cookingList()', central)
        self.assertIn('case CHOOSE:showCookingChooser()', central)
        self.assertIn('resumeCooking(active)', central)
        self.assertIn('default:showQuietKitchen()', central)
        self.assertIn('CookingPanelRules.central(pending.size()', central)
        self.assertIn('TimerAlarm.list(this)', central)
        self.assertNotIn('silence(', central)
        self.assertNotIn('acknowledge(', central)
        self.assertNotIn("chooseRecipe(", menu)
        self.assertIn('art.view("chef_guide/book"', MAIN)
        self.assertIn('catalogPageFromCatalog=false;showCategory("",false)', MAIN)
        self.assertNotIn("prefs.edit()", menu)
        self.assertNotIn("timers.", menu)

    def test_plan_recipe_return(self):
        for marker in ('()->openPlanDish(recipe)', 'recipeId==planReturnRecipe',
                       'planReturnY=scroll==null?0:scroll.getScrollY()', 'target.scrollTo(0,y)',
                       'state.putString("planSelectedDate",planSelectedDate)',
                       'state.getString("planSelectedDate","")', 'catalogPageSave(state)', 'catalogPageRestore(state)'):
            self.assertIn(marker, MAIN)

    def test_shopping_entries_and_return(self):
        self.assertGreaterEqual(MAIN.count('navigate("shopping")'), 5)
        for marker in ('"Перейти в покупки"', '"Покупки на неделю"', 'private void showShopping()', 'private void shoppingPicker()'):
            self.assertIn(marker, MAIN)
        self.assertIn('shoppingReturnScreen=NavigationSection.shoppingReturn(screen)', MAIN)
        self.assertIn('state.putString("shoppingReturnScreen",shoppingReturnScreen)', MAIN)
        self.assertIn('state.getString("shoppingReturnScreen","home")', MAIN)
        self.assertRegex(MAIN, r'if\(screen\.equals\("shopping"\)\)\{String target=NavigationSection\.shoppingReturn\(shoppingReturnScreen\);[^}]+navigate\(target\);return;\}')


if __name__ == "__main__":
    unittest.main(verbosity=2)
