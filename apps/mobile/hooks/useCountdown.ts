import { useCallback, useEffect, useRef, useState } from "react";

/**
 * A one-shot seconds countdown. `start(n)` (re)starts it at n; `secondsLeft`
 * ticks to 0. Used for the OTP resend cooldown — seeded from the API's
 * retry-after on a throttle, or a courtesy interval after each send.
 */
export function useCountdown(): { secondsLeft: number; start: (seconds: number) => void } {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  const clear = useCallback(() => {
    if (timer.current) {
      clearInterval(timer.current);
      timer.current = null;
    }
  }, []);

  const start = useCallback(
    (seconds: number) => {
      clear();
      setSecondsLeft(Math.max(0, Math.floor(seconds)));
      if (seconds <= 0) return;
      timer.current = setInterval(() => {
        setSecondsLeft((s) => {
          if (s <= 1) {
            clear();
            return 0;
          }
          return s - 1;
        });
      }, 1000);
    },
    [clear]
  );

  useEffect(() => clear, [clear]);

  return { secondsLeft, start };
}
