#!/usr/bin/env python3
"""Package the verified static TEST release for the restricted Beget receiver."""
import json,re,zipfile
from pathlib import Path
root=Path(__file__).resolve().parents[1]
dist=root/'.chef-preview-dist'
meta=json.loads((dist/'build.json').read_text())
assert meta['test'] is True and meta['production_api_enabled'] is False
assert meta['branch']=='feature/chef-pwa-parity'
allowed=re.compile(r'(?:index\.html|build\.json|robots\.txt|GNOME-Recipes/(?:[A-Za-z0-9_-]+/)*[A-Za-z0-9_-]+\.(?:html|json|js|css|webmanifest|png|webp|jpg|jpeg|svg|ttf|woff|woff2|mp3|txt))\Z')
files=[]
for p in sorted(dist.rglob('*')):
    assert not p.is_symlink(),p
    if not p.is_file(): continue
    name=p.relative_to(dist).as_posix()
    if name=='_headers': continue # Netlify-specific config, not executable on Beget.
    assert allowed.fullmatch(name),name
    assert p.stat().st_size<=67108864,name
    files.append((p,name))
assert len(files)<10000 and sum(p.stat().st_size for p,_ in files)<=536870912
out=root/'.chef-beget-test.zip'
with zipfile.ZipFile(out,'w',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as z:
    for p,name in files: z.write(p,name)
assert out.stat().st_size<=268435456
with zipfile.ZipFile(out) as z: assert z.testzip() is None
print('Beget TEST ZIP:',len(files),'files,',out.stat().st_size,'bytes')
