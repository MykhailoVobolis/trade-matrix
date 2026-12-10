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
let sessionAccessTokenOwners = new Map<string, string>();

export function getAuthSessionGeneration() {
  return authSessionGeneration;
}

export function isAuthSessionGenerationCurrent(generation: number) {
  return authSessionGeneration === generation;
}

export function advanceAuthSessionGeneration(): number;
export function advanceAuthSessionGeneration(accessToken: null): number;
export function advanceAuthSessionGeneration(
  accessToken: string,
  userId: string,
): number;
export function advanceAuthSessionGeneration(
  accessToken: string | null = null,
  userId?: string,
) {
  authSessionGeneration += 1;
  sessionAccessTokenOwners = new Map();

  if (accessToken && userId) {
    sessionAccessTokenOwners.set(accessToken, userId);
  }

  return authSessionGeneration;
}

export function rememberAuthSessionAccessToken(
  accessToken: string,
  userId: string,
) {
  sessionAccessTokenOwners.set(accessToken, userId);
}

export function isCurrentAuthSessionAccessToken(accessToken: string) {
  return sessionAccessTokenOwners.has(accessToken);
}

export function getAuthUserIdForAccessToken(accessToken: string) {
  return sessionAccessTokenOwners.get(accessToken) ?? null;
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
  sessionAccessTokenOwners.set(payload.accessToken, payload.currentUser.id);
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
