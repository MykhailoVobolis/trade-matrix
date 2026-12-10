"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";

import type {
  PendingTwoFactorChallenge,
  TwoFactorMethod,
} from "@/lib/auth/auth-model";
import { createSafeAuthStorage } from "@/lib/auth/auth-persist-storage";
import { advanceAuthSessionGeneration } from "@/lib/auth/auth-session-sync";

type AuthTwoFactorStore = {
  preferredMethod: TwoFactorMethod;
  pendingChallenge: PendingTwoFactorChallenge | null;
  verifiedAt: string | null;
  startChallenge: (payload: {
    method: TwoFactorMethod;
    twoFactorToken: string | null;
    redirectTo: string;
  }) => void;
  completeChallenge: () => void;
  setPreferredMethod: (method: TwoFactorMethod) => void;
  clearChallenge: () => void;
};

export const useAuthTwoFactorStore = create<AuthTwoFactorStore>()(
  persist(
    (set) => ({
      preferredMethod: "email",
      pendingChallenge: null,
      verifiedAt: null,
      startChallenge({ method, twoFactorToken, redirectTo }) {
        advanceAuthSessionGeneration();
        set({
          preferredMethod: method,
          pendingChallenge: {
            method,
            twoFactorToken,
            redirectTo,
            issuedAt: new Date().toISOString(),
          },
          verifiedAt: null,
        });
      },
      completeChallenge() {
        set({
          pendingChallenge: null,
          verifiedAt: new Date().toISOString(),
        });
      },
      setPreferredMethod(method) {
        set({
          preferredMethod: method,
        });
      },
      clearChallenge() {
        advanceAuthSessionGeneration();
        set({
          pendingChallenge: null,
        });
      },
    }),
    {
      name: "tm-auth-two-factor",
      storage: createJSONStorage(() => createSafeAuthStorage("sessionStorage")),
      skipHydration: true,
      partialize: (state) => ({
        preferredMethod: state.preferredMethod,
        pendingChallenge: state.pendingChallenge,
        verifiedAt: state.verifiedAt,
      }),
    },
  ),
);
