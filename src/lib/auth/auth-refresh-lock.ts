import { isAuthSessionGenerationCurrent } from "@/lib/auth/auth-session-sync";

const authRefreshLockName = "trade-matrix:auth-refresh";

export async function withAuthRefreshLock<T>(
  generation: number,
  operation: () => Promise<T>,
): Promise<T | null> {
  if (!isAuthSessionGenerationCurrent(generation)) {
    return null;
  }

  const lockManager =
    typeof navigator === "undefined" ? undefined : navigator.locks;

  if (!lockManager) {
    throw new Error(
      "Secure session refresh is not supported in this browser context.",
    );
  }

  return lockManager.request(authRefreshLockName, async () => {
    if (!isAuthSessionGenerationCurrent(generation)) {
      return null;
    }

    return operation();
  });
}
