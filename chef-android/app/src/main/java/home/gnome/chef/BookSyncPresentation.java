package home.gnome.chef;

import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import java.util.Objects;
import java.util.TimeZone;

/** User-facing results of the existing verified book refresh. No I/O or Android dependency. */
final class BookSyncPresentation {
    enum Status {
        IDLE, CHECKING, CURRENT, UPDATED, OFFLINE, FAILED;

        String message(long lastSuccessfulCheck) {
            switch(this) {
                case CHECKING:return "Проверяем обновления…";
                case CURRENT:return "У вас последняя версия книги";
                case UPDATED:return "Книга успешно обновлена";
                case OFFLINE:return "Нет подключения к интернету";
                case FAILED:return "Не удалось обновить книгу. Попробуйте позже";
                default:return lastSuccessfulCheck>0?"":"Книга ещё не проверялась";
            }
        }
    }

    static Status finish(boolean success,boolean internetAvailable,String before,String after) {
        if(!success)return internetAvailable?Status.FAILED:Status.OFFLINE;
        return Objects.equals(before,after)?Status.CURRENT:Status.UPDATED;
    }

    static String format(long checked,TimeZone timezone) {
        SimpleDateFormat date=new SimpleDateFormat("dd.MM.yyyy 'в' HH:mm",Locale.forLanguageTag("ru-RU"));
        date.setTimeZone(timezone);
        return date.format(new Date(checked));
    }
}
