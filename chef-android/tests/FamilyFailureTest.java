package home.gnome.chef;
import static home.gnome.chef.FamilyFailure.Kind.*;

public class FamilyFailureTest {
    static void expect(int status,String path,String code,FamilyFailure.Kind kind){
        FamilyFailure e=FamilyFailure.http(status,path,code,"private-example");
        if(e.kind!=kind||FamilyFailure.safe(e).contains("private-example"))throw new AssertionError(kind);
    }
    public static void main(String[] args){
        String rpc="/rest/v1/rpc/chef_people";
        expect(404,rpc,"PGRST202",FUNCTION);
        expect(404,"/rest/v1/rpc/chef_book","",FUNCTION);
        expect(404,"/rest/v1/chef_shared_recipes","",OBJECT);
        expect(401,rpc,"",AUTH);
        expect(403,rpc,"42501",ACCESS);
        expect(503,rpc,"",SERVER);
        expect(429,rpc,"",SERVER);
        expect(400,"/auth/v1/token?grant_type=password","invalid_credentials",AUTH);
        if(FamilyFailure.http(400,rpc,"","not a member").kind!=MEMBERSHIP)throw new AssertionError();
        String offline=FamilyFailure.safe(new java.net.UnknownHostException("private-example"));
        if(!offline.equals(new FamilyFailure(NETWORK).getMessage()))throw new AssertionError();
        if(FamilyFailure.safe(new java.io.IOException("private-example")).contains("private-example"))throw new AssertionError();
        System.out.println("FamilyFailure PASS");
    }
}
