import { queryOptions, type QueryClient } from "@tanstack/react-query";

import {
  getRegistryImportsRequest,
  getRegistryImportStatsRequest,
} from "@/lib/tables/tables-api";
import type {
  RegistryImportItem,
  RegistryImportStats,
  RegistryImportStatus,
} from "@/lib/tables/tables-api";

export const IMPORT_ACTIVE_POLLING_INTERVAL_MS = 2_000;
export const IMPORT_WAITING_POLLING_INTERVAL_MS = 15_000;

export const getRegistryImportStatsQueryKey = (accessToken: string | null) =>
  ["registry-import-stats", accessToken] as const;

export function getRegistryImportStatsQueryOptions(accessToken: string | null) {
  return queryOptions({
    queryKey: getRegistryImportStatsQueryKey(accessToken),
    queryFn: () => {
      if (!accessToken) {
        throw new Error("Authentication required.");
      }

      return getRegistryImportStatsRequest({ accessToken });
    },
    enabled: Boolean(accessToken),
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: false,
  });
}

export function getRegistryImportPollingInterval(
  stats?: RegistryImportStats,
  observedStatuses: readonly RegistryImportStatus[] = [],
): number | false {
  if (!stats) {
    return IMPORT_ACTIVE_POLLING_INTERVAL_MS;
  }

  const hasObservedActiveImport = observedStatuses.some(
    (status) => status === "queued" || status === "processing",
  );

  if (
    stats.queuedCount > 0 ||
    stats.processingCount > 0 ||
    hasObservedActiveImport
  ) {
    return IMPORT_ACTIVE_POLLING_INTERVAL_MS;
  }

  if (
    stats.awaitingMappingCount > 0 ||
    observedStatuses.includes("awaiting_mapping")
  ) {
    return IMPORT_WAITING_POLLING_INTERVAL_MS;
  }

  return false;
}

export async function invalidateRegistryImportAnalyticsQueries(
  queryClient: QueryClient,
) {
  const queryKeys = [
    ["overview"],
    ["suppliers"],
    ["buyers"],
    ["products"],
  ] as const;

  await Promise.all(
    queryKeys.map((queryKey) =>
      queryClient.cancelQueries({
        queryKey,
        predicate: (query) =>
          query.isActive() &&
          query.state.fetchStatus === "fetching" &&
          query.state.data === undefined,
      }),
    ),
  );

  await Promise.all([
    ...queryKeys.map((queryKey) => queryClient.invalidateQueries({ queryKey })),
  ]);
}

export function getRegistryImportBatchQueryOptions(
  accessToken: string | null,
  ids: readonly string[],
  startedAt?: number,
) {
  return queryOptions({
    queryKey: [
      "registry-imports",
      "upload-feedback",
      accessToken,
      ids,
      startedAt,
    ],
    enabled: Boolean(accessToken && ids.length),
    queryFn: async ({ signal }): Promise<RegistryImportItem[]> => {
      if (!accessToken) throw new Error("Authentication required.");
      const remaining = new Set(ids);
      const items = new Map<string, RegistryImportItem>();
      const perPage = 100;
      for (let page = 1; remaining.size > 0; page += 1) {
        signal.throwIfAborted();
        const result = await getRegistryImportsRequest({
          accessToken,
          page,
          perPage,
        });
        signal.throwIfAborted();
        for (const item of result.items) {
          if (remaining.delete(item.id)) items.set(item.id, item);
        }
        if (result.items.length === 0 || page * perPage >= result.total) break;
      }
      return Array.from(items.values());
    },
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: false,
    refetchInterval: (query) => {
      const items = query.state.data;
      if (!items) return IMPORT_ACTIVE_POLLING_INTERVAL_MS;
      if (
        items.some(
          (item) => item.status === "queued" || item.status === "processing",
        )
      )
        return IMPORT_ACTIVE_POLLING_INTERVAL_MS;
      if (
        items.length < ids.length ||
        items.some((item) => item.status === "awaiting_mapping")
      )
        return IMPORT_WAITING_POLLING_INTERVAL_MS;
      return false;
    },
  });
}
