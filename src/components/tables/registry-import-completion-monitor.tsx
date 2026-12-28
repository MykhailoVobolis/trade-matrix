"use client";

import { useEffect, useRef } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";

import { useAuthSessionStore } from "@/lib/auth/auth-session-store";
import {
  getRegistryImportPollingInterval,
  getRegistryImportStatsQueryOptions,
  invalidateRegistryImportAnalyticsQueries,
} from "@/lib/tables/registry-import-query";
import type { RegistryImportStats } from "@/lib/tables/tables-api";

type StatsSnapshot = {
  sessionUserId: string;
  stats: RegistryImportStats;
};

export function RegistryImportCompletionMonitor() {
  const queryClient = useQueryClient();
  const accessToken = useAuthSessionStore((state) => state.accessToken);
  const sessionUserId = useAuthSessionStore(
    (state) => state.currentUser?.id ?? null,
  );
  const statsQuery = useQuery({
    ...getRegistryImportStatsQueryOptions(accessToken),
    refetchInterval: (query) =>
      getRegistryImportPollingInterval(query.state.data),
  });
  const statsSnapshotRef = useRef<StatsSnapshot | null>(null);
  const focusReconciliationRef = useRef<Promise<void> | null>(null);
  const focusStatsRefreshInFlightRef = useRef(false);
  const refetchStats = statsQuery.refetch;

  useEffect(() => {
    const currentStats = statsQuery.data;

    if (!accessToken || !sessionUserId || !currentStats) {
      if (!sessionUserId) {
        statsSnapshotRef.current = null;
      }
      return;
    }

    const previousSnapshot = statsSnapshotRef.current;

    if (previousSnapshot?.sessionUserId !== sessionUserId) {
      statsSnapshotRef.current = { sessionUserId, stats: currentStats };
      return;
    }

    statsSnapshotRef.current = { sessionUserId, stats: currentStats };

    if (focusStatsRefreshInFlightRef.current || !previousSnapshot) {
      return;
    }

    const previousStats = previousSnapshot.stats;
    const previouslyActiveCount =
      previousStats.queuedCount + previousStats.processingCount;
    const activeCount = currentStats.queuedCount + currentStats.processingCount;
    const completedCountIncreased =
      currentStats.completedCount > previousStats.completedCount;
    const activeCycleEnded = previouslyActiveCount > 0 && activeCount === 0;

    if (completedCountIncreased || activeCycleEnded) {
      void invalidateRegistryImportAnalyticsQueries(queryClient);
    }
  }, [accessToken, queryClient, sessionUserId, statsQuery.data]);

  useEffect(() => {
    if (!accessToken || !sessionUserId) {
      statsSnapshotRef.current = null;
      return;
    }

    const handleWindowFocus = () => {
      if (focusReconciliationRef.current) {
        return;
      }

      focusStatsRefreshInFlightRef.current = true;
      const task = (async () => {
        try {
          const refreshedStats = await refetchStats({ cancelRefetch: false });

          if (refreshedStats.data) {
            statsSnapshotRef.current = {
              sessionUserId,
              stats: refreshedStats.data,
            };
          }
        } finally {
          focusStatsRefreshInFlightRef.current = false;
        }

        await invalidateRegistryImportAnalyticsQueries(queryClient);
      })();

      focusReconciliationRef.current = task;
      void task.then(
        () => {
          if (focusReconciliationRef.current === task) {
            focusReconciliationRef.current = null;
          }
        },
        () => {
          if (focusReconciliationRef.current === task) {
            focusReconciliationRef.current = null;
          }
        },
      );
    };

    window.addEventListener("focus", handleWindowFocus);
    return () => window.removeEventListener("focus", handleWindowFocus);
  }, [accessToken, queryClient, refetchStats, sessionUserId]);

  return null;
}
