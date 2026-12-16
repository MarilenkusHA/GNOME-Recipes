package android.graphics;
public final class BitmapFactory {
    public static final class Options {
        public boolean inJustDecodeBounds;
        public int outWidth,outHeight;
    }
    // The test exercises sync, not the native image decoder.
    public static Object decodeByteArray(byte[] bytes,int off,int len,Options opts){
        if(!opts.inJustDecodeBounds)throw new AssertionError("Unexpected decode");
        opts.outWidth=opts.outHeight=1;
        return null;
    }
}
