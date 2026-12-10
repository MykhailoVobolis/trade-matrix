const API_BASE_URL = (
  process.env.NEXT_PUBLIC_API_URL || "http://localhost:8000"
).replace(/\/$/, "");

import type { AuthUser } from "@/lib/auth/auth-model";
import { withAuthRefreshLock } from "@/lib/auth/auth-refresh-lock";
import {
  getAuthUserIdForAccessToken,
  getAuthSessionGeneration,
  isCurrentAuthSessionAccessToken,
  isAuthSessionGenerationCurrent,
  notifySessionInvalidated,
  notifySessionRefreshed,
} from "@/lib/auth/auth-session-sync";

type RequestOptions = {
  path: string;
  method?: "GET" | "POST" | "PATCH" | "DELETE";
  body?: BodyInit | FormData | Record<string, unknown> | undefined;
  headers?: HeadersInit;
  accessToken?: string | null;
  credentials?: RequestCredentials;
  retryOnUnauthorized?: boolean;
};

type BlobResponsePayload = {
  blob: Blob;
  headers: Headers;
};

type ApiValidationIssue = {
  path?: string;
  message?: string;
};

type ApiErrorPayload = {
  message?: string | string[];
  code?: string;
  error?:
    | string
    | {
        code?: string;
        message?: string;
        details?: ApiValidationIssue[];
      };
};

type RefreshResponse = {
  accessToken: string;
  tokenType: "Bearer";
  message: string;
  user: AuthUser;
};

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly details: ApiValidationIssue[] = [],
    public readonly code?: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

function isFormData(value: RequestOptions["body"]): value is FormData {
  return typeof FormData !== "undefined" && value instanceof FormData;
}

function buildUrl(path: string) {
  if (path.startsWith("http://") || path.startsWith("https://")) {
    return path;
  }

  return `${API_BASE_URL}${path}`;
}

async function parseResponse(response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    return (await response.json()) as unknown;
  }

  const text = await response.text();
  return text ? text : null;
}

async function parseBlobResponse(response: Response) {
  return response.blob();
}

function getErrorMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== "object") {
    return fallback;
  }

  const typedPayload = payload as ApiErrorPayload;
  const nestedMessage =
    typedPayload.error && typeof typedPayload.error === "object"
      ? typedPayload.error.message
      : typedPayload.error;
  return normalizeErrorMessage(
    typedPayload.message ?? nestedMessage ?? fallback,
  );
}

function normalizeErrorMessage(message: string | string[]) {
  return Array.isArray(message) ? message.join(" ") : message;
}

function getErrorDetails(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return [];
  }

  const typedPayload = payload as ApiErrorPayload;
  return typedPayload.error && typeof typedPayload.error === "object"
    ? (typedPayload.error.details ?? [])
    : [];
}

function getErrorCode(payload: unknown) {
  if (!payload || typeof payload !== "object") {
    return undefined;
  }

  const typedPayload = payload as ApiErrorPayload;
  return (
    typedPayload.code ??
    (typedPayload.error && typeof typedPayload.error === "object"
      ? typedPayload.error.code
      : undefined)
  );
}

function ensureCurrentAuthSession(generation: number) {
  if (!isAuthSessionGenerationCurrent(generation)) {
    throw new ApiError("The authentication session changed.", 401);
  }
}

let refreshRequest: {
  generation: number;
  promise: Promise<string | null>;
} | null = null;

async function executeFetch({
  path,
  method,
  headers,
  body,
  credentials,
  accessToken,
}: {
  path: string;
  method: "GET" | "POST" | "PATCH" | "DELETE";
  headers?: HeadersInit;
  body?: BodyInit;
  credentials: RequestCredentials;
  accessToken?: string | null;
}) {
  const requestHeaders = new Headers(headers);

  if (accessToken) {
    requestHeaders.set("Authorization", `Bearer ${accessToken}`);
  }

  const response = await fetch(buildUrl(path), {
    method,
    headers: requestHeaders,
    body,
    credentials,
  });

  const payload = await parseResponse(response);

  return {
    response,
    payload,
  };
}

async function refreshAccessToken(
  credentials: RequestCredentials,
  generation: number,
  expectedUserId: string | null,
) {
  if (!isAuthSessionGenerationCurrent(generation)) return null;

  if (refreshRequest?.generation === generation) {
    return refreshRequest.promise;
  }

  const promise = withAuthRefreshLock(generation, async () => {
    const { response, payload } = await executeFetch({
      path: "/api/auth/refresh",
      method: "POST",
      credentials,
    });

    if (!response.ok) {
      const code = getErrorCode(payload);
      const restriction =
        code === "ACCOUNT_BLOCKED" || code === "ACCESS_EXPIRED"
          ? {
              code: code as "ACCOUNT_BLOCKED" | "ACCESS_EXPIRED",
              message: getErrorMessage(
                payload,
                "Access to this account is restricted.",
              ),
            }
          : undefined;
      notifySessionInvalidated(restriction, generation);
      return null;
    }

    const refreshPayload = payload as RefreshResponse;

    if (expectedUserId && refreshPayload.user.id !== expectedUserId) {
      notifySessionInvalidated(undefined, generation);
      return null;
    }

    if (
      !notifySessionRefreshed(
        {
          accessToken: refreshPayload.accessToken,
          currentUser: refreshPayload.user,
        },
        generation,
      )
    ) {
      return null;
    }

    return refreshPayload.accessToken;
  });
  refreshRequest = { generation, promise };

  try {
    return await promise;
  } finally {
    if (refreshRequest?.promise === promise) refreshRequest = null;
  }
}

export async function requestJson<T>({
  path,
  method = "GET",
  body,
  headers,
  accessToken,
  credentials = "include",
  retryOnUnauthorized = true,
}: RequestOptions): Promise<T> {
  const authGeneration = getAuthSessionGeneration();
  const expectedUserId = accessToken
    ? getAuthUserIdForAccessToken(accessToken)
    : null;
  if (accessToken && !isCurrentAuthSessionAccessToken(accessToken)) {
    throw new ApiError("The authentication session changed.", 401);
  }
  let requestBody: BodyInit | undefined;

  if (body !== undefined) {
    if (isFormData(body)) {
      requestBody = body;
    } else if (
      typeof body === "string" ||
      body instanceof Blob ||
      body instanceof URLSearchParams ||
      body instanceof ArrayBuffer
    ) {
      requestBody = body as BodyInit;
    } else {
      const requestHeaders = new Headers(headers);
      requestHeaders.set("Content-Type", "application/json");
      headers = requestHeaders;
      requestBody = JSON.stringify(body);
    }
  }

  let { response, payload } = await executeFetch({
    path,
    method,
    headers,
    body: requestBody,
    credentials,
    accessToken,
  });
  ensureCurrentAuthSession(authGeneration);

  if (
    response.status === 401 &&
    retryOnUnauthorized &&
    accessToken &&
    path !== "/api/auth/refresh"
  ) {
    const refreshedAccessToken = await refreshAccessToken(
      credentials,
      authGeneration,
      expectedUserId,
    );
    ensureCurrentAuthSession(authGeneration);

    if (
      refreshedAccessToken &&
      isAuthSessionGenerationCurrent(authGeneration)
    ) {
      const retryResult = await executeFetch({
        path,
        method,
        headers,
        body: requestBody,
        credentials,
        accessToken: refreshedAccessToken,
      });

      response = retryResult.response;
      payload = retryResult.payload;
      ensureCurrentAuthSession(authGeneration);
    }
  }

  if (!response.ok) {
    const code = getErrorCode(payload);

    if (code === "ACCOUNT_BLOCKED" || code === "ACCESS_EXPIRED") {
      notifySessionInvalidated(
        {
          code,
          message: getErrorMessage(
            payload,
            "Access to this account is restricted.",
          ),
        },
        authGeneration,
      );
    }

    throw new ApiError(
      getErrorMessage(payload, "Request failed."),
      response.status,
      getErrorDetails(payload),
      code,
    );
  }

  ensureCurrentAuthSession(authGeneration);

  return payload as T;
}

export async function requestBlob({
  path,
  method = "GET",
  body,
  headers,
  accessToken,
  credentials = "include",
  retryOnUnauthorized = true,
}: RequestOptions): Promise<BlobResponsePayload> {
  const authGeneration = getAuthSessionGeneration();
  const expectedUserId = accessToken
    ? getAuthUserIdForAccessToken(accessToken)
    : null;
  if (accessToken && !isCurrentAuthSessionAccessToken(accessToken)) {
    throw new ApiError("The authentication session changed.", 401);
  }
  let requestBody: BodyInit | undefined;

  if (body !== undefined) {
    if (isFormData(body)) {
      requestBody = body;
    } else if (
      typeof body === "string" ||
      body instanceof Blob ||
      body instanceof URLSearchParams ||
      body instanceof ArrayBuffer
    ) {
      requestBody = body as BodyInit;
    } else {
      const requestHeaders = new Headers(headers);
      requestHeaders.set("Content-Type", "application/json");
      headers = requestHeaders;
      requestBody = JSON.stringify(body);
    }
  }

  let response = await fetch(buildUrl(path), {
    method,
    headers: (() => {
      const requestHeaders = new Headers(headers);

      if (accessToken) {
        requestHeaders.set("Authorization", `Bearer ${accessToken}`);
      }

      return requestHeaders;
    })(),
    body: requestBody,
    credentials,
  });
  ensureCurrentAuthSession(authGeneration);

  if (
    response.status === 401 &&
    retryOnUnauthorized &&
    accessToken &&
    path !== "/api/auth/refresh"
  ) {
    const refreshedAccessToken = await refreshAccessToken(
      credentials,
      authGeneration,
      expectedUserId,
    );
    ensureCurrentAuthSession(authGeneration);

    if (
      refreshedAccessToken &&
      isAuthSessionGenerationCurrent(authGeneration)
    ) {
      const retryHeaders = new Headers(headers);
      retryHeaders.set("Authorization", `Bearer ${refreshedAccessToken}`);

      response = await fetch(buildUrl(path), {
        method,
        headers: retryHeaders,
        body: requestBody,
        credentials,
      });
      ensureCurrentAuthSession(authGeneration);
    }
  }

  if (!response.ok) {
    const payload = await parseResponse(response);
    ensureCurrentAuthSession(authGeneration);
    const code = getErrorCode(payload);

    if (code === "ACCOUNT_BLOCKED" || code === "ACCESS_EXPIRED") {
      notifySessionInvalidated(
        {
          code,
          message: getErrorMessage(
            payload,
            "Access to this account is restricted.",
          ),
        },
        authGeneration,
      );
    }

    throw new ApiError(
      getErrorMessage(payload, "Request failed."),
      response.status,
      getErrorDetails(payload),
      code,
    );
  }

  const blob = await parseBlobResponse(response);
  ensureCurrentAuthSession(authGeneration);

  return {
    blob,
    headers: response.headers,
  };
}
