from pathlib import Path
import json, os, subprocess, sys
root=Path(__file__).resolve().parents[2]
reports=root/'chef-android/app/build/reports'
stable='ed4ab19b9edb92109078c48b8dfa709e6211fba7'
base=os.environ.get('CHEF_14_4_BASE','8a90fc9f23b62d98deaea9dda0330bc6058739f6')
def show(rev,path):
    return subprocess.check_output(['git','show',f'{rev}:{path}'],cwd=root)
def report(name):
    data=json.loads((reports/name).read_text())
    assert data['cases'] and data['failed']==0 and all(row['result']=='PASS' for row in data['cases']),name
    return data['cases']
assert len(report('combined-compatibility.json'))>=158
rows=report('stable-upgrade.json')
assert len(rows)>=25 and len({row['case'] for row in rows})==len(rows)
fixture=json.loads((reports/'stable-088-synthetic-fixture.json').read_text())
assert fixture['sourceSha']==stable and fixture['cache']['apkVersion']==90
log=Path(sys.argv[1]).read_text()
assert 'SYNTHETIC stable 0.1.88 fixture created by legacy session and journal code' in log
assert 'StableUpgrade:' in log
for path in ['data.json','chef-android/app/src/main/assets/recipes.json']:
    # Canonical data.json is fetched by inherited CI, not modified in Git.
    assert show(base,path)==show('HEAD',path),path
book=json.loads(show('HEAD','chef-android/app/src/main/assets/recipes.json'))
assert all(not any(k in r for k in ('ingredientChoices','conditionalInstructions')) and r['id'] not in range(903,908) for r in book['recipes'])
print(f'PASS 14.4: {len(rows)} upgrade cases; inherited 158 combined retained; no experimental bundled recipes')
