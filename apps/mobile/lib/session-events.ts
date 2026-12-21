/* ─────────────────────────────────────────────
   Sportsbook Platform mobile — forced sign-out bridge

   The api-client transport lives outside React, but a
   foreground 401 whose refresh fails must kick the UI
   back to the auth stack. This tiny pub/sub lets the
   transport's onUnauthorized notify the SessionProvider
   without the transport importing React.
   ───────────────────────────────────────────── */

type ForcedSignOutListener = () => void;

let listener: ForcedSignOutListener | null = null;

/** Register the SessionProvider's handler. Returns an unsubscribe fn. */
export function onForcedSignOut(cb: ForcedSignOutListener): () => void {
  listener = cb;
  return () => {
    if (listener === cb) listener = null;
  };
}

/** Called by the transport when a foreground session becomes invalid. */
export function emitForcedSignOut(): void {
  listener?.();
}
