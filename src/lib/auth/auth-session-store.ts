"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useAuthTwoFactorStore } from "@/lib/auth/auth-two-factor-store";

import { refreshSessionRequest } from "@/lib/auth/auth-api";
import type { AuthUser, PendingVerification } from "@/lib/auth/auth-model";
import {
  advanceAuthSessionGeneration,
  getAuthSessionGeneration,
  isAuthSessionGenerationCurrent,
  rememberAuthSessionAccessToken,
  setAuthSessionSyncHandlers,
} from "@/lib/auth/auth-session-sync";
import type { AuthAccessRestriction } from "@/lib/auth/auth-session-sync";

type AuthBootstrapStatus = "idle" | "bootstrapping" | "ready";

type AuthSessionPayload = {
  accessToken: string;
  currentUser: AuthUser;
};

type AuthSessionStore = {
  accessToken: string | null;
  currentUser: AuthUser | null;
  pendingVerification: PendingVerification | null;
  isAuthenticated: boolean;
  isAuthReady: boolean;
  bootstrapStatus: AuthBootstrapStatus;
  accessRestriction: AuthAccessRestriction | null;
  adminAccessDenied: string | null;
  isAdminAccessDenied: boolean;
  bootstrapSession: (options?: { skipRefresh?: boolean }) => Promise<void>;
  restoreSessionFromRefresh: () => Promise<boolean>;
  beginAuthFlow: () => number;
  completeSignIn: (payload: AuthSessionPayload) => void;
  signOut: () => void;
  setAdminAccessDenied: (message: string) => void;
  clearAdminAccessDenied: () => void;
  setPendingVerification: (email: string) => void;
  markVerificationComplete: () => void;
  clearPendingVerification: () => void;
  updateCurrentUser: (patch: Partial<AuthUser>) => void;
};

export const useAuthSessionStore = create<AuthSessionStore>()(
  persist(
    (set, get) => ({
      accessToken: null,
      currentUser: null,
      pendingVerification: null,
      isAuthenticated: false,
      isAuthReady: false,
      bootstrapStatus: "idle",
      accessRestriction: null,
      adminAccessDenied: null,
      isAdminAccessDenied: false,
      async bootstrapSession({ skipRefresh = false } = {}) {
        if (get().bootstrapStatus !== "idle") {
          return;
        }

        set({
          bootstrapStatus: "bootstrapping",
        });
        const authGeneration = getAuthSessionGeneration();

        if (skipRefresh) {
          set({
            accessToken: null,
            currentUser: null,
            isAuthenticated: false,
            isAuthReady: true,
            bootstrapStatus: "ready",
          });
          return;
        }

        const { accessToken, currentUser } = get();

        if (!accessToken || !currentUser) {
          set({
            accessToken: null,
            currentUser: null,
            isAuthenticated: false,
            isAuthReady: true,
            bootstrapStatus: "ready",
          });
          return;
        }
        rememberAuthSessionAccessToken(accessToken);

        try {
          const session = await refreshSessionRequest();

          if (!isAuthSessionGenerationCurrent(authGeneration)) return;
          rememberAuthSessionAccessToken(session.accessToken);

          set({
            accessToken: session.accessToken,
            currentUser: session.currentUser,
            isAuthenticated: true,
            isAuthReady: true,
            bootstrapStatus: "ready",
            accessRestriction: null,
            adminAccessDenied: null,
            isAdminAccessDenied: false,
          });
        } catch {
          if (!isAuthSessionGenerationCurrent(authGeneration)) return;

          set({
            accessToken: null,
            currentUser: null,
            isAuthenticated: false,
            isAuthReady: true,
            bootstrapStatus: "ready",
          });
        }
      },
      async restoreSessionFromRefresh() {
        if (get().bootstrapStatus === "bootstrapping") {
          return false;
        }

        set({
          bootstrapStatus: "bootstrapping",
          isAuthReady: false,
        });
        const authGeneration = getAuthSessionGeneration();

        try {
          const session = await refreshSessionRequest();

          if (!isAuthSessionGenerationCurrent(authGeneration)) {
            return get().isAuthenticated;
          }
          rememberAuthSessionAccessToken(session.accessToken);

          set({
            accessToken: session.accessToken,
            currentUser: session.currentUser,
            isAuthenticated: true,
            isAuthReady: true,
            bootstrapStatus: "ready",
            accessRestriction: null,
            adminAccessDenied: null,
            isAdminAccessDenied: false,
          });

          return true;
        } catch {
          if (!isAuthSessionGenerationCurrent(authGeneration)) {
            return get().isAuthenticated;
          }

          set({
            accessToken: null,
            currentUser: null,
            isAuthenticated: false,
            isAuthReady: true,
            bootstrapStatus: "ready",
          });

          return false;
        }
      },
      beginAuthFlow() {
        useAuthTwoFactorStore.getState().clearChallenge();
        set({
          pendingVerification: null,
          accessRestriction: null,
          adminAccessDenied: null,
          isAdminAccessDenied: false,
        });
        return getAuthSessionGeneration();
      },
      completeSignIn({ accessToken, currentUser }) {
        advanceAuthSessionGeneration(accessToken);
        set({
          accessToken,
          currentUser,
          isAuthenticated: true,
          isAuthReady: true,
          bootstrapStatus: "ready",
          accessRestriction: null,
          adminAccessDenied: null,
          isAdminAccessDenied: false,
        });
      },
      signOut() {
        advanceAuthSessionGeneration();
        set({
          accessToken: null,
          currentUser: null,
          pendingVerification: null,
          isAuthenticated: false,
          isAuthReady: true,
          bootstrapStatus: "ready",
          adminAccessDenied: null,
          isAdminAccessDenied: false,
        });
      },
      setAdminAccessDenied(message) {
        set({ adminAccessDenied: message, isAdminAccessDenied: true });
      },
      clearAdminAccessDenied() {
        set({ adminAccessDenied: null });
      },
      setPendingVerification(email) {
        set({
          pendingVerification: {
            email: email.trim().toLowerCase(),
            state: "code_sent",
            sentAt: new Date().toISOString(),
          },
        });
      },
      markVerificationComplete() {
        const pendingVerification = get().pendingVerification;

        if (!pendingVerification) {
          return;
        }

        set({
          pendingVerification: {
            ...pendingVerification,
            state: "verified",
          },
        });
      },
      clearPendingVerification() {
        set({
          pendingVerification: null,
        });
      },
      updateCurrentUser(patch) {
        const currentUser = get().currentUser;

        if (!currentUser) {
          return;
        }

        set({
          currentUser: {
            ...currentUser,
            ...patch,
          },
        });
      },
    }),
    {
      name: "tm-auth-session",
      storage: createJSONStorage(() => localStorage),
      skipHydration: true,
      partialize: (state) => ({
        accessToken: state.accessToken,
        currentUser: state.currentUser,
        pendingVerification: state.pendingVerification,
      }),
    },
  ),
);

setAuthSessionSyncHandlers({
  onSessionRefreshed: ({ accessToken, currentUser }) => {
    const previousState = useAuthSessionStore.getState();
    const isAdmin = currentUser.role === "ADMIN";
    useAuthSessionStore.setState({
      accessToken,
      currentUser,
      isAuthenticated: true,
      isAuthReady: true,
      bootstrapStatus: "ready",
      accessRestriction: null,
      adminAccessDenied: isAdmin
        ? null
        : previousState.isAdminAccessDenied
          ? (previousState.adminAccessDenied ??
            "Administrator access is required. Your account permissions may have changed.")
          : null,
      isAdminAccessDenied: !isAdmin && previousState.isAdminAccessDenied,
    });
  },
  onSessionInvalidated: (restriction) => {
    useAuthTwoFactorStore.getState().clearChallenge();
    useAuthSessionStore.setState({
      accessToken: null,
      currentUser: null,
      pendingVerification: null,
      isAuthenticated: false,
      isAuthReady: true,
      bootstrapStatus: "ready",
      accessRestriction: restriction ?? null,
      adminAccessDenied: null,
      isAdminAccessDenied: false,
    });
  },
});
