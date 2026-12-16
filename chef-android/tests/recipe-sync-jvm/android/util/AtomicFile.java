package android.util;

import java.io.*;
import java.nio.file.*;

public final class AtomicFile {
    private final File base,stage;
    public AtomicFile(File base){this.base=base;this.stage=new File(base+".stage");}
    public FileInputStream openRead()throws IOException{return new FileInputStream(base);}
    public FileOutputStream startWrite()throws IOException{return new FileOutputStream(stage);}
    public void finishWrite(FileOutputStream file)throws IOException{
        file.close();
        Files.move(stage.toPath(),base.toPath(),StandardCopyOption.ATOMIC_MOVE,StandardCopyOption.REPLACE_EXISTING);
    }
    public void failWrite(FileOutputStream file)throws IOException{file.close();Files.deleteIfExists(stage.toPath());}
}
