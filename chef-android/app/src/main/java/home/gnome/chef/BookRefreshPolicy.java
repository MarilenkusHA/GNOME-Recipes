package home.gnome.chef;

import java.util.ArrayList;
import java.util.List;
import java.util.function.Consumer;

/** Process-wide ownership and request coalescing for the foreground recipe book. */
final class BookRefreshPolicy {
    static final class PollOwner {
        private Runnable detach;
        // All ownership changes are made on the Android main thread.
        void claim(Runnable next) {
            if (detach == next) return;
            if (detach != null) detach.run();
            detach = next;
        }
        void release(Runnable owner) {
            if (detach != owner) return;
            detach = null;
            owner.run();
        }
    }

    static final class Flight {
        private final List<Consumer<Boolean>> waiters = new ArrayList<>();
        synchronized boolean join(Consumer<Boolean> listener) {
            boolean start = waiters.isEmpty();
            waiters.add(listener);
            return start;
        }
        synchronized List<Consumer<Boolean>> complete() {
            List<Consumer<Boolean>> listeners = new ArrayList<>(waiters);
            waiters.clear();
            return listeners;
        }
    }

    static boolean advances(String previousRef, String candidateRef, String comparison,
                            String mergeBase, int behind) {
        return previousRef.isEmpty() || (!previousRef.equals(candidateRef)
                && "ahead".equals(comparison) && previousRef.equals(mergeBase) && behind == 0);
    }
}
