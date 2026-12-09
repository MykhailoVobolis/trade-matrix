const googleAuthIntentKey = "tm-google-auth-intent";
const googleAuthIntentTtlMs = 5 * 60 * 1000;

export function markGoogleAuthIntent() {
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.setItem(googleAuthIntentKey, String(Date.now()));
  } catch {
    // The OAuth flow can still continue when storage is unavailable.
  }
}

export function consumeGoogleAuthIntent() {
  if (typeof window === "undefined") return false;

  try {
    const value = window.sessionStorage.getItem(googleAuthIntentKey);
    window.sessionStorage.removeItem(googleAuthIntentKey);

    if (!value) return false;

    const timestamp = Number(value);
    const age = Date.now() - timestamp;

    return (
      Number.isFinite(timestamp) && age >= 0 && age <= googleAuthIntentTtlMs
    );
  } catch {
    return false;
  }
}

export function clearGoogleAuthIntent() {
  if (typeof window === "undefined") return;

  try {
    window.sessionStorage.removeItem(googleAuthIntentKey);
  } catch {
    // The auth session can be cleared when storage is unavailable.
  }
}
