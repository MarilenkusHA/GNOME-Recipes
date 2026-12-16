package home.gnome.chef;

import org.json.JSONArray;
import org.json.JSONObject;

/** Real current FamilyProtocol decoder, with synthetic JSON and no network. */
final class CurrentAndroid {
    public static void main(String[] args) throws Exception {
        String owner="11111111-1111-4111-8111-111111111111";
        String family="11111111-1111-4111-8111-111111111112";
        JSONObject row=FamilyProtocol.args("id",family,"owner_id",owner,"role","owner","name","Synthetic",
                "member_count",1,"name_version",1,"alias",null,"alias_version",null,"alias_revision",24);
        FamilyProtocol.Transport transport=new FamilyProtocol.Transport() {
            public JSONArray legacyFamilies() { throw new AssertionError("Unexpected fallback"); }
            public String rpc(String method,JSONObject params) throws Exception {
                if (method.equals("chef_my_families_v2")) return new JSONArray().put(row).toString();
                if (!method.equals("chef_set_family_alias_v2") || !params.isNull("p_version"))
                    throw new AssertionError("Unexpected legacy mutation");
                return FamilyProtocol.args("result","conflict","alias",null,"alias_version",null,"alias_revision",24).toString();
            }
        };
        FamilyProtocol.Snapshot snapshot=FamilyProtocol.list(transport,owner);
        if (!snapshot.v2 || snapshot.rows.getJSONObject(0).getLong("alias_revision")!=24)
            throw new AssertionError("Legacy decoder lost family");
        JSONObject conflict=FamilyProtocol.rename(transport,snapshot,family,"New alias",null,false,false);
        if (!conflict.getString("result").equals("conflict") || !conflict.isNull("alias_version"))
            throw new AssertionError("Legacy decoder lost conflict");
        row.put("alias_version",24);
        try {
            FamilyProtocol.list(transport,owner);
            throw new AssertionError("Current decoder incorrectly accepted changed null-pair");
        } catch(FamilyFailure expected) {
            if (expected.kind!=FamilyFailure.Kind.ACCESS) throw expected;
        }
        System.out.println("PASS current Android list, conflict and rejection of incompatible null/number pair");
    }
}
