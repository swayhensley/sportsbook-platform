import { useEffect, useRef, useState } from "react";

/**
 * A wall-clock countdown to a fixed `deadline` (ms epoch). Unlike a tick-counter,
 * it derives `secondsLeft` from Date.now() on every tick, so it SELF-CORRECTS
 * after the app is backgrounded and the JS timer is throttled/paused — on
 * foreground it jumps to the true remaining time. `onExpire` fires once when the
 * deadline passes while active. Cleared on deactivate/unmount (no zombie timer).
 *
 * This is what gives the STK poll a hard stop at the timeout horizon that stays
 * accurate across app background/foreground.
 */
export function useDeadline(deadline: number | null, active: boolean, onExpire: () => void): number {
  const [secondsLeft, setSecondsLeft] = useState(0);
  const onExpireRef = useRef(onExpire);
  onExpireRef.current = onExpire;
  const firedRef = useRef(false);

  useEffect(() => {
    if (!active || deadline == null) {
      setSecondsLeft(0);
      firedRef.current = false;
      return;
    }
    const tick = (): void => {
      const remainingMs = deadline - Date.now();
      const secs = Math.max(0, Math.ceil(remainingMs / 1000));
      setSecondsLeft(secs);
      if (secs <= 0 && !firedRef.current) {
        firedRef.current = true;
        onExpireRef.current();
      }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [deadline, active]);

  return secondsLeft;
}
