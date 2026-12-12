"""Generate an offline *debug-only* test app in a disposable copy, never in the review tree."""
from pathlib import Path
import shutil
import sys

source = Path('chef-android')
out = Path(sys.argv[1])
assert out.parent.resolve() == source.resolve().parent and out.name == 'notebook-fixture'
shutil.copytree(source, out, ignore=shutil.ignore_patterns('build','.gradle','google-services.json','*.jks'))
gradle=out/'app/build.gradle'
gradle.write_text(gradle.read_text().replace("applicationId 'home.gnome.chef'", "applicationId 'home.gnome.chef.curltest'"))
manifest=out/'app/src/main/AndroidManifest.xml'
manifest.write_text(manifest.read_text().replace('<uses-permission android:name="android.permission.INTERNET"/>',''))
base=out/'app/src/main/java/home/gnome/chef'
p=base/'MainActivity.java'
s=p.read_text()
a=s.index('        void loadEntry(int entry,int token)')
b=s.index('        boolean valid(',a)
s=s[:a]+'''        void loadEntry(int entry,int token){
            handler.postDelayed(()->{if(token==generation)acceptEntry(entry,2,sample[entry]);},85);
        }
'''+s[b:]
a=s.index('        familyCloud=new FamilyCloud(this,prefs);')
s=s[:a]+'''        prefs.edit().putBoolean("profile:nameConfigured",true).putBoolean("notificationPrompted",true).apply();
        handler.postDelayed(()->new PaperTest().run(),1700);
'''+s[a:]
s=s.rstrip()[:-1]+(source/'tests/NotebookScenario.inc').read_text()+'\n}\n'
p.write_text(s)
p=base/'NotebookCurl.java'
s=p.read_text().replace('    @Override protected void onDraw(Canvas c){','''    static int frames;
    @Override protected void onDraw(Canvas c){
        if(!c.isHardwareAccelerated())throw new AssertionError("software canvas");
        if(progress>.01f&&progress<.99f)frames++;''')
p.write_text(s)
