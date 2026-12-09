import type { AuthUser } from "@/lib/auth/auth-model";

type AuthSessionSyncHandlers = {
  onSessionRefreshed?: (payload: {
    accessToken: string;
    currentUser: AuthUser;
  }) => void;
  onSessionInvalidated?: (restriction?: AuthAccessRestriction) => void;
};

export type AuthAccessRestriction = {
  code: "ACCOUNT_BLOCKED" | "ACCESS_EXPIRED";
  message: string;
};

const handlers: AuthSessionSyncHandlers = {};
let authSessionGeneration = 0;
let sessionAccessTokens = new Set<string>();

export function getAuthSessionGeneration() {
  return authSessionGeneration;
}

export function isAuthSessionGenerationCurrent(generation: number) {
  return authSessionGeneration === generation;
}

export function advanceAuthSessionGeneration(
  accessToken: string | null = null,
) {
  authSessionGeneration += 1;
  sessionAccessTokens = accessToken ? new Set([accessToken]) : new Set();
  return authSessionGeneration;
}

export function rememberAuthSessionAccessToken(accessToken: string) {
  sessionAccessTokens.add(accessToken);
}

export function isCurrentAuthSessionAccessToken(accessToken: string) {
  return sessionAccessTokens.has(accessToken);
}

export function setAuthSessionSyncHandlers(
  nextHandlers: AuthSessionSyncHandlers,
) {
  handlers.onSessionRefreshed = nextHandlers.onSessionRefreshed;
  handlers.onSessionInvalidated = nextHandlers.onSessionInvalidated;
}

export function notifySessionRefreshed(
  payload: {
    accessToken: string;
    currentUser: AuthUser;
  },
  generation = authSessionGeneration,
) {
  if (!isAuthSessionGenerationCurrent(generation)) return false;
  sessionAccessTokens.add(payload.accessToken);
  handlers.onSessionRefreshed?.(payload);
  return true;
}

export function notifySessionInvalidated(
  restriction?: AuthAccessRestriction,
  generation = authSessionGeneration,
) {
  if (!isAuthSessionGenerationCurrent(generation)) return false;
  advanceAuthSessionGeneration();
  handlers.onSessionInvalidated?.(restriction);
  return true;
}
