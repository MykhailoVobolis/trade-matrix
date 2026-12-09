const googleAuthIntentCookie = "tm-google-auth-intent";
const googleAuthIntentStorageKey = "tm-google-auth-intent";
const googleAuthIntentTtlMs = 30 * 60 * 1000;

function getCookieAttributes(maxAgeSeconds: number) {
  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  return `; Max-Age=${maxAgeSeconds}; Path=/; SameSite=Lax${secure}`;
}

export function markGoogleAuthIntent() {
  if (typeof window === "undefined") return;

  try {
    document.cookie = `${googleAuthIntentCookie}=${Date.now()}${getCookieAttributes(
      Math.ceil(googleAuthIntentTtlMs / 1000),
    )}`;
  } catch {
    // The session storage fallback still supports same-tab OAuth.
  }

  try {
    window.sessionStorage.setItem(
      googleAuthIntentStorageKey,
      String(Date.now()),
    );
  } catch {
    // The OAuth flow can still continue when storage is unavailable.
  }
}

export function consumeGoogleAuthIntent() {
  if (typeof window === "undefined") return false;

  let value: string | null | undefined;

  try {
    const cookiePrefix = `${googleAuthIntentCookie}=`;
    value = document.cookie
      .split(";")
      .map((cookie) => cookie.trim())
      .find((cookie) => cookie.startsWith(cookiePrefix))
      ?.slice(cookiePrefix.length);
  } catch {
    // Fall back to the current tab's session storage.
  }

  if (!value) {
    try {
      value = window.sessionStorage.getItem(googleAuthIntentStorageKey);
    } catch {
      // The flow cannot be restored when both browser stores are unavailable.
    }
  }

  clearGoogleAuthIntent();

  if (!value) return false;

  const timestamp = Number(value);
  const age = Date.now() - timestamp;

  return Number.isFinite(timestamp) && age >= 0 && age <= googleAuthIntentTtlMs;
}

export function clearGoogleAuthIntent() {
  if (typeof window === "undefined") return;

  try {
    document.cookie = `${googleAuthIntentCookie}=; ${getCookieAttributes(0)}`;
  } catch {
    // Session storage is cleared independently below.
  }

  try {
    window.sessionStorage.removeItem(googleAuthIntentStorageKey);
  } catch {
    // The auth session can be cleared when storage is unavailable.
  }
}
