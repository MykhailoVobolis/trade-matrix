"use client";

import { create } from "zustand";
import { createJSONStorage, persist } from "zustand/middleware";
import { useAuthTwoFactorStore } from "@/lib/auth/auth-two-factor-store";

import { ApiError } from "@/lib/api/http-client";
import { refreshSessionRequest } from "@/lib/auth/auth-api";
import type { AuthUser, PendingVerification } from "@/lib/auth/auth-model";
import { createSafeAuthStorage } from "@/lib/auth/auth-persist-storage";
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
  cancelPendingBootstrap: () => void;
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

function getPersistedPendingVerification(
  persistedState: unknown,
): PendingVerification | null {
  if (!persistedState || typeof persistedState !== "object") {
    return null;
  }

  const candidate = (persistedState as Record<string, unknown>)[
    "pendingVerification"
  ];

  if (!candidate || typeof candidate !== "object") {
    return null;
  }

  const record = candidate as Record<string, unknown>;
  const email = typeof record.email === "string" ? record.email.trim() : "";
  const state = record.state;
  const sentAt = record.sentAt;

  if (
    !email ||
    email.length > 320 ||
    !email.includes("@") ||
    (state !== "code_sent" && state !== "verified") ||
    typeof sentAt !== "string" ||
    !Number.isFinite(Date.parse(sentAt))
  ) {
    return null;
  }

  return {
    email: email.toLowerCase(),
    state,
    sentAt,
  };
}

function getAccessRestriction(error: unknown): AuthAccessRestriction | null {
  if (
    !(error instanceof ApiError) ||
    (error.code !== "ACCOUNT_BLOCKED" && error.code !== "ACCESS_EXPIRED")
  ) {
    return null;
  }

  return {
    code: error.code,
    message: error.message,
  };
}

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
        const finishStaleBootstrap = () => {
          if (get().bootstrapStatus !== "bootstrapping") return;

          set({
            isAuthReady: true,
            bootstrapStatus: "ready",
          });
        };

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

        try {
          const session = await refreshSessionRequest();

          if (!isAuthSessionGenerationCurrent(authGeneration)) {
            finishStaleBootstrap();
            return;
          }
          rememberAuthSessionAccessToken(
            session.accessToken,
            session.currentUser.id,
          );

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
        } catch (error) {
          if (!isAuthSessionGenerationCurrent(authGeneration)) {
            finishStaleBootstrap();
            return;
          }

          set({
            accessToken: null,
            currentUser: null,
            isAuthenticated: false,
            isAuthReady: true,
            bootstrapStatus: "ready",
            accessRestriction: getAccessRestriction(error),
          });
        }
      },
      cancelPendingBootstrap() {
        if (get().bootstrapStatus !== "bootstrapping") return;

        advanceAuthSessionGeneration();
        set({
          isAuthReady: true,
          bootstrapStatus: "ready",
        });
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
        advanceAuthSessionGeneration(accessToken, currentUser.id);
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
      storage: createJSONStorage(() => createSafeAuthStorage("localStorage")),
      skipHydration: true,
      version: 1,
      migrate: (persistedState) => ({
        pendingVerification: getPersistedPendingVerification(persistedState),
      }),
      merge: (persistedState, currentState) => ({
        ...currentState,
        pendingVerification: getPersistedPendingVerification(persistedState),
      }),
      partialize: (state) => ({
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
