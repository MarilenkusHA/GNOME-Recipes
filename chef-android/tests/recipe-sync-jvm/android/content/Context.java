package android.content;

import java.io.*;

// JVM test double, not in the Android source set.
public final class Context {
    private final File files;
    private final byte[] bundled;
    public Context(File files, byte[] bundled) { this.files=files; this.bundled=bundled; }
    public Context getApplicationContext() { return this; }
    public File getFilesDir() { return files; }
    public String getPackageName() { return "home.gnome.chef"; }
    public Packages getPackageManager() { return new Packages(); }
    public Assets getAssets() { return new Assets(); }
    public static final class Packages {
        public Version getPackageInfo(String name,int flags) { return new Version(); }
    }
    public static final class Version { public int versionCode=98; }
    public final class Assets {
        public InputStream open(String name) throws IOException {
            if ("recipes.json".equals(name)) return new ByteArrayInputStream(bundled);
            throw new FileNotFoundException(name);
        }
    }
}
