package home.gnome.chef;
import org.json.*;
import java.net.*;
import java.net.http.*;
import java.nio.file.*;
import java.time.Duration;

/** Compiled ONLY with the exact accepted 17-1 FamilyProtocol source. */
final class Chef18PreviousMatrix {
    static final HttpClient http=HttpClient.newHttpClient();
    static void ok(String name,boolean value){if(!value)throw new AssertionError(name);System.out.println("PASS previous Android / fixed: "+name);}
    static FamilyProtocol.Transport rpc(String base,String token){
        URI uri=URI.create(base);
        if(!"http".equals(uri.getScheme())||!"127.0.0.1".equals(uri.getHost())||uri.getPort()<1||uri.getUserInfo()!=null)throw new AssertionError("loopback only");
        return new FamilyProtocol.Transport(){
            public JSONArray legacyFamilies(){throw new AssertionError("unexpected legacy fallback");}
            public String rpc(String method,JSONObject args)throws Exception{
                var request=HttpRequest.newBuilder(URI.create(base+"/rpc/"+method)).timeout(Duration.ofSeconds(12))
                    .header("Authorization","Bearer "+token).header("Content-Type","application/json")
                    .POST(HttpRequest.BodyPublishers.ofString(args.toString())).build();
                var result=http.send(request,HttpResponse.BodyHandlers.ofString());
                if(result.statusCode()!=200)throw new AssertionError("unexpected response "+result.statusCode());
                return result.body();
            }
        };
    }
    static String result(JSONObject x){return x.getString("result");}
    public static void main(String[] args)throws Exception{
        JSONObject fixture=new JSONObject(Files.readString(Path.of(System.getenv("CHEF18_FIXTURE"))));
        ok("fixed fixture",fixture.getString("mode").equals("fixed"));
        JSONObject b=fixture.getJSONObject("users").getJSONObject("b");
        var t=rpc(fixture.getString("base"),b.getString("token"));
        String u=b.getString("id"),f=fixture.getJSONObject("families").getString("a");
        var start=FamilyProtocol.list(t,u);
        JSONObject initial=FamilyProtocol.member(start.rows,f);
        ok("reads memberships under old decoder",start.rows.length()==2&&initial.isNull("alias_version"));
        JSONObject saved=FamilyProtocol.rename(t,start,f,"Прежний клиент QA",initial.get("alias_version"),false,false);
        ok("first alias",result(saved).equals("ok"));
        JSONObject replaced=FamilyProtocol.rename(t,start,f,"Прежний клиент QA два",saved.get("alias_version"),false,false);
        ok("subsequent edit",result(replaced).equals("ok"));
        ok("reset",result(FamilyProtocol.rename(t,start,f,"",replaced.get("alias_version"),false,true)).equals("ok"));
        var latest=FamilyProtocol.list(t,u);
        var row=FamilyProtocol.member(latest.rows,f);
        ok("legacy null pair remains valid",row.isNull("alias")&&row.isNull("alias_version"));
        ok("legacy retry fails safely after tombstone",result(FamilyProtocol.rename(t,latest,f,"Попытка QA",row.get("alias_version"),false,false)).equals("conflict"));
        ok("no accidental alias resurrection",FamilyProtocol.member(FamilyProtocol.list(t,u).rows,f).isNull("alias"));
    }
}
