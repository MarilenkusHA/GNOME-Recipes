package home.gnome.chef;

import java.io.IOException;

/** Only fixed copy crosses the UI boundary. Never echo server messages or URLs. */
final class FamilyFailure extends IOException {
    enum Kind { FUNCTION, AUTH, MEMBERSHIP, ACCESS, OBJECT, NETWORK, SERVER, INPUT, SESSION, VERIFY_EMAIL, BOUND, TOO_LARGE, CHOOSE, DISABLED, UPDATE, OWNER_EXISTS, UNBOUND_REQUEST, OTHER }
    final Kind kind;
    final boolean missingRpc;

    FamilyFailure(Kind kind) {
        this(kind,false);
    }
    private FamilyFailure(Kind kind,boolean missingRpc){
        super(message(kind));this.kind=kind;this.missingRpc=missingRpc;
    }

    private static String message(Kind kind) {
        switch(kind){
            case FUNCTION:return "Эта функция семейной книги пока недоступна на сервере. Повторите позже.";
            case AUTH:return "Требуется авторизация. Проверьте вход в аккаунт.";
            case MEMBERSHIP:return "Вы не состоите в этой семье. Проверьте состав семьи.";
            case ACCESS:return "У вас нет прав на это действие.";
            case OBJECT:return "Запись удалена или больше недоступна.";
            case NETWORK:return "Нет связи с семейной книгой. Проверьте подключение к интернету.";
            case SERVER:return "Сервер временно недоступен. Повторите позже.";
            case INPUT:return "Проверьте введённые данные.";
            case VERIFY_EMAIL:return "Сначала подтвердите электронную почту.";
            case BOUND:return "Устройство уже связано с другим аккаунтом. Личные данные не будут смешиваться.";
            case TOO_LARGE:return "Ответ слишком большой. Попробуйте открыть отдельную запись.";
            case CHOOSE:return "Выберите семью в разделе «Мои семьи».";
            case DISABLED:return "Дополнительные членства пока отключены на сервере.";
            case UPDATE:return "Обновите приложение для работы с несколькими семьями.";
            case OWNER_EXISTS:return "У вас уже есть своя семья.";
            case UNBOUND_REQUEST:return "В старой незавершённой заявке нет ID семьи. Необходимо проверить исходную семью перед повторной отправкой.";
            case SESSION:return "Не удалось прочитать данные входа. Проверьте авторизацию.";
            default:return "Не удалось выполнить операцию. Попробуйте позже.";
        }
    }

    static FamilyFailure http(int status,String path,String code,String detail){
        boolean rpc=path.startsWith("/rest/v1/rpc/");
        if(status==401||"PGRST301".equals(code)||"invalid_credentials".equals(code)||
           path.startsWith("/auth/v1/token")&&status==400)return new FamilyFailure(Kind.AUTH);
        if("55000".equals(code)&&"additional memberships disabled".equals(detail))return new FamilyFailure(Kind.DISABLED);
        if("55000".equals(code)&&"client update required".equals(detail))return new FamilyFailure(Kind.UPDATE);
        if("23505".equals(code)&&"У вас уже есть своя семья".equals(detail))return new FamilyFailure(Kind.OWNER_EXISTS);
        if("membership required".equals(detail)||"family membership required".equals(detail))return new FamilyFailure(Kind.MEMBERSHIP);
        if(status==403||"42501".equals(code)||"owner required".equals(detail))return new FamilyFailure(Kind.ACCESS);
        if(status>=500||status==408||status==429)return new FamilyFailure(Kind.SERVER);
        if("PGRST116".equals(code)||"P0002".equals(code))return new FamilyFailure(Kind.OBJECT);
        if(rpc&&(status==404||"PGRST202".equals(code)||"42883".equals(code)))return new FamilyFailure(Kind.FUNCTION,"PGRST202".equals(code)||"42883".equals(code));
        if(status==404)return new FamilyFailure(Kind.OBJECT);
        if("not a member".equals(detail)||"membership required".equals(detail))return new FamilyFailure(Kind.MEMBERSHIP);
        if(status==400||status==422)return new FamilyFailure(Kind.INPUT);
        return new FamilyFailure(Kind.OTHER);
    }

    static String safe(Exception e){
        if(e instanceof FamilyFailure)return e.getMessage();
        if(e instanceof java.net.SocketTimeoutException||e instanceof java.net.SocketException||
           e instanceof java.net.UnknownHostException||e instanceof javax.net.ssl.SSLException)return message(Kind.NETWORK);
        if(e instanceof IllegalArgumentException)return message(Kind.INPUT);
        if(e instanceof IOException)return message(Kind.SESSION);
        return message(Kind.OTHER);
    }
}
