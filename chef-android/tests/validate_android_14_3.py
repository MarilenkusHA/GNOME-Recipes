from pathlib import Path
import json,re,subprocess,sys
root=Path(__file__).resolve().parents[2]
src=root/'chef-android/app/src/main/java/home/gnome/chef'
new=(root/'.github/workflows/chef-android-14-3-integration.yml').read_text()
gradle=(root/'chef-android/app/build.gradle').read_text()
activity=(src/'MainActivity.java').read_text()
pinned=[
 ('e292920cc3c072d7817991b636ffb92e8f751cd5', '.github/workflows/chef-ingredient-choices-v1.yml'),
 ('9631fda9c9ac5212cc1988a6fcd9a87480efc279', '.github/workflows/chef-multi-family-android.yml')
]
def show(sha,path):
    return subprocess.check_output(['git','show',f'{sha}:{path}'],cwd=root,text=True)
def tasks(value): return set(re.findall(r':app:\w+',value))
def scripts(value): return set(re.findall(r'python3\s+(chef-android/tests/\w+\.py)',value))
def jvm(value):
    fixed=set(re.findall(r'java -cp /tmp/catalog-jvm home\.gnome\.chef\.(\w+)',value))
    loop=re.search(r'for name in (.+?); do',value)
    return fixed|set(x+'Test' for x in loop.group(1).split())
inherited=set()
for sha,path in pinned:
    old=show(sha,path);inherited|=tasks(old)
    assert tasks(old)<=tasks(new),tasks(old)-tasks(new)
    assert scripts(old)<=scripts(new),scripts(old)-scripts(new)
    assert jvm(old)<=jvm(new),jvm(old)-jvm(new)
    for check in ['sha256sum -c','git hash-object data.json','cmp - chef-android/tests/choice-v1-editor','recipe-ui-preview.json','*.apk']:
        assert check in new
assert "branches: [feature/chef-android-14-3-integration]" in new
assert "if: github.ref == 'refs/heads/feature/chef-android-14-3-integration'" in new
assert 'paths:' not in new and 'cancel-in-progress: false' in new
log=Path(sys.argv[1]).read_text()
for task in tasks(new):
    assert re.search(r'^> Task '+re.escape(task)+r'(?=\s|$)',log,re.M),f'{task} not executed'
for task in ('verifyConditionalInstructionBaseline','verifyConditionalInstructions','verifyMultiFamilyProtocol','verifyMixedRouteBaseline','verifyCombinedCompatibility'):
    assert f"tasks.register('{task}', JavaExec)" in gradle
assert 'BUILD SUCCESSFUL' in log
reports=root/'chef-android/app/build/reports'
expected=['ingredient-compatibility.json','conditional-baseline.json','conditional-instructions.json','multi-family-android.json','mixed-route-baseline.json','combined-compatibility.json']
for name in expected:
    p=reports/name;assert p.is_file() and p.stat().st_size>2,name
    data=json.loads(p.read_text());rows=data['cases'] if isinstance(data,dict) else data
    assert isinstance(rows,list) and rows,name
    assert all(r['result']=='PASS' for r in rows),name
    if isinstance(data,dict): assert data['failed']==0,name
    print(f'PASS report {name}: {len(rows)} rows')
# Existing detailed-TTS and cookingAdvice guard is run separately, unchanged.
assert 'CombinedRecipeRules.requireRoute(r,selectedMethods(r))' in activity
assert 'ConditionalInstructions.step(recipe,step,choiceMethods(recipe)' in activity
assert 'ConditionalInstructions.adviceStep(recipe,step,selected' in activity
assert 'IngredientChoices.projectRecipe(recipe,choiceMethods(recipe)' in activity
assert 'IngredientChoices.projectRecipe(recipe,hasMethodGroups(recipe)?planMethods(recipe,entry):null' in activity
assert 'CookingFamilyBridge.capture(cookingSessions.state(),ingredientAccount()' in activity
assert 'CookingFamilyBridge.canReturn(point,cookingSessions.state(),ingredientAccount())' in activity
assert 'resetAccountCookingViews();renderAtSameScroll();' in activity
assert 'if(CombinedRecipeRules.mixed(saved)&&!CombinedRecipeRules.frozenValid' in (src/'CookingSessions.java').read_text()
assert 'CombinedRecipeRules.validateTransition(old,r)' in (src/'RecipeCatalogNormalize.java').read_text()
assert not (root/'chef-android/app/src/main/assets/combined-route').exists()
assert not (root/'chef-android/app/src/release/assets/combined-route').exists()
assert not list((root/'chef-android/app/build/outputs').rglob('*.apk'))
print('PASS named inherited tasks, fixture isolation, integration wiring and artifact completeness')
