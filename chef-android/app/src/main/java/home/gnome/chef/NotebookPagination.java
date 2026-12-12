package home.gnome.chef;
import java.util.ArrayList;
import java.util.List;
/** Split already shaped text into consecutive, non-overlapping line ranges. */
final class NotebookPagination {
    static final class Page {
        final int first,end;
        Page(int first,int end){this.first=first;this.end=end;}
    }
    static List<Page> split(int[] tops,int firstHeight,int otherHeight){
        if(tops==null||tops.length<2||firstHeight<=0||otherHeight<=0)throw new IllegalArgumentException("geometry");
        for(int i=1;i<tops.length;i++)if(tops[i]<tops[i-1])throw new IllegalArgumentException("line positions");
        List<Page> pages=new ArrayList<>();
        int first=0,lines=tops.length-1;
        while(first<lines){
            int height=pages.isEmpty()?firstHeight:otherHeight,end=first+1;
            while(end<lines&&tops[end+1]-tops[first]<=height)end++;
            pages.add(new Page(first,end));first=end;
        }
        return pages;
    }
}
