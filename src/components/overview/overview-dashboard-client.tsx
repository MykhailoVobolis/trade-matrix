"use client";

import {
  startTransition,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { useMutation } from "@tanstack/react-query";
import { usePathname, useRouter, useSearchParams } from "next/navigation";

import { OverviewDashboardScreen } from "@/components/overview/overview-dashboard-screen";
import { OverviewPrintScreen } from "@/components/overview/overview-print-screen";
import { useAuthSessionStore } from "@/lib/auth/auth-session-store";
import {
  exportDashboardPdf,
  exportThemeVariables,
} from "@/lib/pdf/dashboard-pdf-export";
import {
  buildOverviewBaseSearchParams,
  exportOverviewRequest,
  getOverviewFilterOptionsRequest,
  type OverviewExportFormat,
  type OverviewFilterOptionsDimension,
} from "@/lib/overview/overview-api";
import {
  useOverviewQuery,
  useOverviewTableQuery,
} from "@/lib/overview/overview-query";
import {
  getDefaultOverviewFilterState,
  normalizeOverviewFilterState,
  parseOverviewSearchParams,
  persistOverviewFilterState,
  readPersistedOverviewFilterState,
  serializeOverviewSearchParams,
  type OverviewFilterState,
  type OverviewFilterValues,
  type OverviewTableState,
} from "@/lib/overview/overview-url-state";
import {
  DASHBOARD_FILTER_NAVIGATION_DRILLDOWN,
  DASHBOARD_FILTER_NAVIGATION_PARAM,
  DASHBOARD_FILTER_NAVIGATION_SIDEBAR,
} from "@/lib/overview/overview-drilldown";

function createUrl(
  pathname: string,
  state: OverviewFilterState,
  preserveDrilldownContext = false,
) {
  const params = serializeOverviewSearchParams(
    normalizeOverviewFilterState(state),
  );

  if (preserveDrilldownContext) {
    params.set(
      DASHBOARD_FILTER_NAVIGATION_PARAM,
      DASHBOARD_FILTER_NAVIGATION_DRILLDOWN,
    );
  }

  const queryString = params.toString();

  return queryString ? `${pathname}?${queryString}` : pathname;
}

type OverviewPrintFilterLabels = {
  buyerRegions: Record<string, string>;
  buyers: Record<string, string>;
  suppliers: Record<string, string>;
};

async function resolveFilterLabels(
  state: OverviewFilterState,
  accessToken: string,
): Promise<OverviewPrintFilterLabels> {
  const result: OverviewPrintFilterLabels = {
    buyerRegions: {},
    buyers: {},
    suppliers: {},
  };

  const tasks: Array<Promise<void>> = [];

  function queueDimension(
    dimension: OverviewFilterOptionsDimension,
    values: string[],
    target: keyof OverviewPrintFilterLabels,
  ) {
    for (const value of values) {
      tasks.push(
        getOverviewFilterOptionsRequest({
          state,
          dimension,
          search: value,
          page: 1,
          limit: 20,
          accessToken,
        }).then((response) => {
          const exactMatch = response.items.find(
            (item) => item.value === value,
          );

          if (exactMatch?.label) {
            result[target][value] = exactMatch.label;
          }
        }),
      );
    }
  }

  queueDimension("buyerRegions", state.buyerRegionCodes, "buyerRegions");
  queueDimension("buyers", state.buyerTaxNumbers, "buyers");
  queueDimension("suppliers", state.supplierTaxNumbers, "suppliers");

  await Promise.all(tasks);

  return result;
}

export function OverviewDashboardClient() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const accessToken = useAuthSessionStore((state) => state.accessToken);
  const parsedState = useMemo(
    () => parseOverviewSearchParams(searchParams),
    [searchParams],
  );
  const searchParamsString = searchParams.toString();
  const navigationSource = searchParams.get(DASHBOARD_FILTER_NAVIGATION_PARAM);
  const isSidebarNavigation =
    navigationSource === DASHBOARD_FILTER_NAVIGATION_SIDEBAR;
  const isDrilldownNavigation =
    navigationSource === DASHBOARD_FILTER_NAVIGATION_DRILLDOWN;
  const persistedState = useMemo(
    () =>
      typeof window !== "undefined" &&
      (!searchParamsString || isSidebarNavigation)
        ? readPersistedOverviewFilterState()
        : null,
    [isSidebarNavigation, searchParamsString],
  );
  const state = persistedState ?? parsedState;
  const currentStateRef = useRef(state);
  useLayoutEffect(() => {
    currentStateRef.current = state;
  }, [state]);

  useEffect(() => {
    if (isSidebarNavigation) {
      const targetUrl = persistedState
        ? createUrl(pathname, persistedState)
        : pathname;

      startTransition(() => {
        router.replace(targetUrl, { scroll: false });
      });
      return;
    }

    if (searchParamsString || !persistedState) {
      return;
    }

    startTransition(() => {
      router.replace(createUrl(pathname, persistedState), {
        scroll: false,
      });
    });
  }, [
    isSidebarNavigation,
    pathname,
    persistedState,
    router,
    searchParamsString,
  ]);

  const overviewQuery = useOverviewQuery({
    state,
    accessToken,
  });
  const overviewTableQuery = useOverviewTableQuery({
    state,
    accessToken,
  });
  const exportReportRef = useRef<HTMLElement | null>(null);
  const [isPdfExportPending, setIsPdfExportPending] = useState(false);
  const [pendingExportFormat, setPendingExportFormat] =
    useState<OverviewExportFormat | null>(null);
  const [pdfExportError, setPdfExportError] = useState<string | null>(null);
  const [printFilterLabels, setPrintFilterLabels] =
    useState<OverviewPrintFilterLabels>({
      buyerRegions: {},
      buyers: {},
      suppliers: {},
    });
  const exportMutation = useMutation({
    mutationFn: async ({
      format,
      exportState,
    }: {
      format: OverviewExportFormat;
      exportState: OverviewFilterState;
      scopeKey: string;
    }) => {
      if (!accessToken) {
        throw new Error("Authentication required.");
      }

      return exportOverviewRequest({
        state: exportState,
        format,
        accessToken,
      });
    },
    onSuccess: ({ blob, fileName }, variables) => {
      if (
        buildOverviewBaseSearchParams(currentStateRef.current).toString() !==
        variables.scopeKey
      ) {
        return;
      }

      const objectUrl = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = objectUrl;
      anchor.download = fileName;
      document.body.append(anchor);
      anchor.click();
      anchor.remove();
      URL.revokeObjectURL(objectUrl);
    },
    onSettled: () => {
      setPendingExportFormat(null);
    },
  });

  function replaceState(
    nextState: OverviewFilterState,
    preserveDrilldownContext = false,
  ) {
    const keepDrilldownContext =
      preserveDrilldownContext && isDrilldownNavigation;

    if (!keepDrilldownContext) {
      persistOverviewFilterState(nextState);
    }

    startTransition(() => {
      router.replace(createUrl(pathname, nextState, keepDrilldownContext), {
        scroll: false,
      });
    });
  }

  function updateOverviewFilters(patch: Partial<OverviewFilterValues>) {
    replaceState({
      ...state,
      ...patch,
      table: {
        ...state.table,
        page: 1,
      },
    });
  }

  function updateTableState(patch: Partial<OverviewTableState>) {
    replaceState(
      {
        ...state,
        table: {
          ...state.table,
          ...patch,
        },
      },
      true,
    );
  }

  function resetFilters() {
    replaceState(getDefaultOverviewFilterState());
  }

  async function exportPdf() {
    const exportState = currentStateRef.current;
    const scopeKey = buildOverviewBaseSearchParams(exportState).toString();

    if (!exportReportRef.current || isPdfExportPending || !accessToken) {
      return;
    }
    if (!overviewQuery.data || overviewQuery.isFetching) {
      return;
    }

    setIsPdfExportPending(true);
    setPdfExportError(null);

    try {
      const exportNode = exportReportRef.current;

      if (!exportNode) {
        throw new Error("PDF export container is unavailable.");
      }

      const resolvedLabels = await resolveFilterLabels(
        exportState,
        accessToken,
      );

      if (
        buildOverviewBaseSearchParams(currentStateRef.current).toString() !==
          scopeKey ||
        overviewQuery.isFetching
      ) {
        return;
      }

      flushSync(() => {
        setPrintFilterLabels(resolvedLabels);
      });

      await exportDashboardPdf({
        exportNode,
        fileName: `overview-report-${exportState.dateFrom}-${exportState.dateTo}.pdf`,
        isCurrentScope: () =>
          buildOverviewBaseSearchParams(currentStateRef.current).toString() ===
            scopeKey && !overviewQuery.isFetching,
      });
    } catch (error) {
      setPdfExportError(
        error instanceof Error ? error.message : "Не вдалося сформувати PDF.",
      );
    } finally {
      setIsPdfExportPending(false);
    }
  }

  return (
    <>
      <OverviewDashboardScreen
        state={state}
        accessToken={accessToken}
        overview={overviewQuery.data}
        overviewTable={overviewTableQuery.data}
        isOverviewLoading={overviewQuery.isLoading}
        isOverviewFetching={overviewQuery.isFetching}
        overviewError={overviewQuery.error?.message ?? null}
        isOverviewTableLoading={overviewTableQuery.isLoading}
        isOverviewTableFetching={overviewTableQuery.isFetching}
        overviewTableError={overviewTableQuery.error?.message ?? null}
        onRetryOverview={() => {
          void overviewQuery.refetch();
        }}
        onRetryOverviewTable={() => {
          void overviewTableQuery.refetch();
        }}
        onUpdateOverviewFilters={updateOverviewFilters}
        onUpdateTableState={updateTableState}
        onResetFilters={resetFilters}
        onExportPdf={() => {
          void exportPdf();
        }}
        isPdfExportPending={isPdfExportPending}
        pdfExportError={pdfExportError}
        onExport={(format) => {
          const exportState = currentStateRef.current;
          setPendingExportFormat(format);
          exportMutation.mutate({
            format,
            exportState,
            scopeKey: buildOverviewBaseSearchParams(exportState).toString(),
          });
        }}
        isExportPending={exportMutation.isPending}
        pendingExportFormat={pendingExportFormat}
      />

      <div
        aria-hidden="true"
        className="pointer-events-none fixed top-0 left-[-200vw] z-[-1] w-[1120px] overflow-hidden bg-background"
        style={exportThemeVariables}
      >
        <OverviewPrintScreen
          reportRef={exportReportRef}
          state={state}
          overview={overviewQuery.data}
          isLoading={overviewQuery.isLoading}
          isFetching={overviewQuery.isFetching}
          error={overviewQuery.error?.message ?? null}
          filterLabels={printFilterLabels}
          onRetry={() => {
            void overviewQuery.refetch();
          }}
        />
      </div>
    </>
  );
}
