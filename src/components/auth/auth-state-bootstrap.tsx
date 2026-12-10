"use client";

import { useEffect } from "react";

import { useAuthRecoveryStore } from "@/lib/auth/auth-recovery-store";
import { useAuthSessionStore } from "@/lib/auth/auth-session-store";
import { useAuthTwoFactorStore } from "@/lib/auth/auth-two-factor-store";

function rehydrateSafely(rehydrate?: () => void | Promise<void>) {
  if (!rehydrate) return Promise.resolve();

  try {
    return Promise.resolve(rehydrate()).then(
      () => undefined,
      () => undefined,
    );
  } catch {
    return Promise.resolve();
  }
}

export function AuthStateBootstrap() {
  useEffect(() => {
    void Promise.all([
      rehydrateSafely(useAuthSessionStore.persist?.rehydrate),
      rehydrateSafely(useAuthRecoveryStore.persist?.rehydrate),
      rehydrateSafely(useAuthTwoFactorStore.persist?.rehydrate),
    ]).then(() => {
      const params = new URLSearchParams(window.location.search);
      const pathname = window.location.pathname;
      const sessionState = useAuthSessionStore.getState();
      const recoveryState = useAuthRecoveryStore.getState();
      const twoFactorState = useAuthTwoFactorStore.getState();
      const isOAuthErrorRedirect =
        pathname === "/app/sign-in" &&
        (params.has("error") || params.has("message"));
      const isEmailVerificationFlow =
        pathname === "/app/verify-code" &&
        Boolean(sessionState.pendingVerification);
      const twoFactorMethod = params.get("method");
      const hasTwoFactorMethod =
        twoFactorMethod === "email" || twoFactorMethod === "totp";
      const isTwoFactorFlow =
        pathname === "/app/two-fa" &&
        (Boolean(twoFactorState.pendingChallenge) || hasTwoFactorMethod);
      const hasActiveRecoveryContext =
        (recoveryState.step === "code_sent" && recoveryState.email) ||
        (recoveryState.step === "code_verified" &&
          recoveryState.email &&
          recoveryState.recoveryToken);
      const isRecoveryFlow =
        [
          "/app/forgot-password",
          "/app/check-your-inbox",
          "/app/reset-password",
        ].includes(pathname) && Boolean(hasActiveRecoveryContext);

      return useAuthSessionStore.getState().bootstrapSession({
        skipRefresh:
          isOAuthErrorRedirect ||
          isEmailVerificationFlow ||
          isTwoFactorFlow ||
          isRecoveryFlow,
      });
    });
  }, []);

  return null;
}
