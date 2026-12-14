package home.gnome.chef;
import java.util.List;
final class NotebookPaginationTest {
    static void check(boolean value){if(!value)throw new AssertionError();}
    public static void main(String[] args){
        int[] tops={0,30,60,90,120,150,180,210,240,270,300};
        List<NotebookPagination.Page> p=NotebookPagination.split(tops,90,150);
        check(p.size()==3);check(p.get(0).first==0&&p.get(0).end==3);
        check(p.get(1).first==3&&p.get(1).end==8);check(p.get(2).first==8&&p.get(2).end==10);
        check(NotebookPagination.split(tops,300,300).size()==1);
        for(int n=1;n<150;n++){
            int[] t=new int[n+1];for(int i=1;i<=n;i++)t[i]=t[i-1]+22+i%5;
            for(int first=30;first<180;first+=9){
                int previous=0;
                for(NotebookPagination.Page x:NotebookPagination.split(t,first,240)){
                    check(x.first==previous&&x.end>x.first&&x.end<=n);
                    check(t[x.end]-t[x.first]<=(x.first==0?first:240)||x.end==x.first+1);previous=x.end;
                }
                check(previous==n);
            }
        }
        System.out.println("PASS notebook pagination: first/continuation capacity, variable line heights, no gaps or duplicate lines");
    }
}
