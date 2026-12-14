package home.gnome.chef;

import java.util.*;

/** Device-local identity and UI generation; no authorization inferred from preferences. */
final class FamilySelection {
    static String selected(List<String> confirmed,String saved){
        if(saved!=null&&confirmed.contains(saved))return saved;
        return confirmed.size()==1?confirmed.get(0):"";
    }
    static String name(String input){
        if(input==null)throw new IllegalArgumentException();
        for(int i=0;i<input.length();){
            int c=input.codePointAt(i);i+=Character.charCount(c);
            if(Character.isISOControl(c)||c==0x2028||c==0x2029)throw new IllegalArgumentException();
        }
        int start=0,end=input.length();
        while(start<end){int c=input.codePointAt(start);if(!space(c))break;start+=Character.charCount(c);}
        while(end>start){int c=input.codePointBefore(end);if(!space(c))break;end-=Character.charCount(c);}
        String n=input.substring(start,end);int count=n.codePointCount(0,n.length());
        if(count<1||count>80)throw new IllegalArgumentException();
        return n;
    }
    private static boolean space(int c){return Character.isWhitespace(c)||Character.isSpaceChar(c);}
    static String key(String account){return "cloud:selectedFamily:"+account;}
    static String positionKey(String account,String family){return "cloud:familyPage:"+account+":"+family;}
    static String draftKey(String account,String family,String object){return account+":"+family+":"+object;}
    static int clampLeaf(int saved,int count){return count<=0?0:Math.min(count-1,Math.max(0,saved));}
    static boolean accepts(long captured,long now,String account,String current,boolean session,boolean foreground){
        return captured==now&&!account.isEmpty()&&account.equals(current)&&session&&foreground;
    }
    static boolean canCreate(boolean v2,List<String> roles){return !roles.contains("owner")&&(v2||roles.isEmpty());}
    static boolean mayFallback(FamilyFailure e){return e.missingRpc;}
}
