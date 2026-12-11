package home.gnome.chef;
import java.util.Arrays;

/** Shared stages remain in order; one alternative stage is selected.
 * Recipe 2 is a legacy full-route replacement, not a shared-stage recipe.
 */
final class CookingRoute {
    static int[] options(int id,boolean[] flags){
        if(id==2&&flags.length==2&&!flags[0]&&flags[1])return new int[]{0,1};
        int[] indices=new int[flags.length];int n=0;
        for(int i=0;i<flags.length;i++)if(flags[i])indices[n++]=i;
        return n>1?Arrays.copyOf(indices,n):new int[0];
    }
    static int selected(int id,boolean[] flags,int requested){
        int n=options(id,flags).length;return requested>=0&&requested<n?requested:0;
    }
    static boolean visible(int id,boolean[] flags,int requested,int group){
        if(group<0||group>=flags.length)return false;
        int[] options=options(id,flags);
        if(options.length==0)return true;
        int chosen=options[selected(id,flags,requested)];
        if(id==2&&flags.length==2&&!flags[0]&&flags[1])return group==chosen;
        return !flags[group]||group==chosen;
    }
}
