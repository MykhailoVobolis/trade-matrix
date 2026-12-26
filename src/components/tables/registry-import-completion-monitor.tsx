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
  accessToken: string;
  stats: RegistryImportStats;
};

export function RegistryImportCompletionMonitor() {
  const queryClient = useQueryClient();
  const accessToken = useAuthSessionStore((state) => state.accessToken);
  const statsQuery = useQuery({
    ...getRegistryImportStatsQueryOptions(accessToken),
    refetchInterval: (query) =>
      getRegistryImportPollingInterval(query.state.data),
  });
  const statsSnapshotRef = useRef<StatsSnapshot | null>(null);
  const focusReconciliationRef = useRef<Promise<void> | null>(null);
  const refetchStats = statsQuery.refetch;

  useEffect(() => {
    const currentStats = statsQuery.data;

    if (!accessToken || !currentStats) {
      return;
    }

    const previousSnapshot = statsSnapshotRef.current;

    if (previousSnapshot?.accessToken !== accessToken) {
      statsSnapshotRef.current = { accessToken, stats: currentStats };
      return;
    }

    statsSnapshotRef.current = { accessToken, stats: currentStats };

    if (focusReconciliationRef.current || !previousSnapshot) {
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
  }, [accessToken, queryClient, statsQuery.data]);

  useEffect(() => {
    if (!accessToken) {
      statsSnapshotRef.current = null;
      return;
    }

    const handleWindowFocus = () => {
      if (focusReconciliationRef.current) {
        return;
      }

      const task = (async () => {
        const refreshedStats = await refetchStats({ cancelRefetch: false });

        if (refreshedStats.data) {
          statsSnapshotRef.current = {
            accessToken,
            stats: refreshedStats.data,
          };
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
  }, [accessToken, queryClient, refetchStats]);

  return null;
}
