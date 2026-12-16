package home.gnome.chef;

import java.time.Instant;
import java.util.TimeZone;

public final class BookSyncPresentationTest {
    private static int checks;
    private static void same(Object want,Object got) {
        if(!want.equals(got))throw new AssertionError(want+" != "+got);
        checks++;
    }

    public static void main(String[] args) {
        long time=Instant.parse("2026-12-16T04:10:59Z").toEpochMilli();
        same("16.12.2026 в 07:10",BookSyncPresentation.format(time,TimeZone.getTimeZone("Europe/Moscow")));
        same("15.12.2026 в 20:10",BookSyncPresentation.format(time,TimeZone.getTimeZone("America/Los_Angeles")));
        same("Книга ещё не проверялась",BookSyncPresentation.Status.IDLE.message(0));
        same("",BookSyncPresentation.Status.IDLE.message(time));
        same("Проверяем обновления…",BookSyncPresentation.Status.CHECKING.message(time));
        same("У вас последняя версия книги",BookSyncPresentation.finish(true,true,"rev1","rev1").message(time));
        same("Книга успешно обновлена",BookSyncPresentation.finish(true,true,"rev1","rev2").message(time));
        same("Нет подключения к интернету",BookSyncPresentation.finish(false,false,"rev1","rev1").message(0));
        same("Не удалось обновить книгу. Попробуйте позже",BookSyncPresentation.finish(false,true,"rev1","rev1").message(time));
        same(BookSyncPresentation.Status.FAILED,BookSyncPresentation.finish(false,true,"rev1","rev2"));
        same(BookSyncPresentation.Status.UPDATED,BookSyncPresentation.finish(true,false,"bundled","rev1"));
        System.out.println("Book sync settings copy, outcome and local minutes: PASS ("+checks+" checks)");
    }
}
