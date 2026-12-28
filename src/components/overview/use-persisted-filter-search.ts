import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useAuthSessionStore } from "@/lib/auth/auth-session-store";

import type { OverviewFilterOption } from "@/lib/overview/overview-api";
import {
  DASHBOARD_FILTER_NAVIGATION_DRILLDOWN,
  DASHBOARD_FILTER_NAVIGATION_PARAM,
  DASHBOARD_FILTER_NAVIGATION_SIDEBAR,
} from "@/lib/overview/overview-drilldown";

type ProductSearchTerm = {
  term: string;
  options: OverviewFilterOption[];
};

type FilterOptionsModule = "overview" | "buyers" | "suppliers" | "products";

function getProductSearchTermsStorageKey(
  module: FilterOptionsModule,
  scopeKey: string,
) {
  return `product-filter-search-terms:${module}:${scopeKey}`;
}

function readProductSearchTerms(
  module: FilterOptionsModule,
  scopeKey: string,
): ProductSearchTerm[] {
  if (typeof window === "undefined") {
    return [];
  }

  try {
    const rawValue = window.sessionStorage.getItem(
      getProductSearchTermsStorageKey(module, scopeKey),
    );

    if (!rawValue) {
      return [];
    }

    const parsedValue: unknown = JSON.parse(rawValue);

    if (!Array.isArray(parsedValue)) {
      return [];
    }

    return parsedValue.flatMap((entry: unknown): ProductSearchTerm[] => {
      if (
        typeof entry !== "object" ||
        entry === null ||
        !("term" in entry) ||
        typeof entry.term !== "string" ||
        !("options" in entry) ||
        !Array.isArray(entry.options)
      ) {
        return [];
      }

      const options = entry.options.filter(
        (option: unknown): option is OverviewFilterOption =>
          typeof option === "object" &&
          option !== null &&
          "value" in option &&
          typeof option.value === "string" &&
          "label" in option &&
          typeof option.label === "string",
      );

      return [{ term: entry.term, options }];
    });
  } catch {
    return [];
  }
}

export function useProductSearchTerms(
  module: FilterOptionsModule,
  filterScopeKey: string,
  enabled = true,
) {
  const userId = useAuthSessionStore((state) => state.currentUser?.id ?? null);
  const scopeKey = JSON.stringify([userId, filterScopeKey]);
  const navigationSource = useFilterNavigationSource();
  const isDrilldownNavigation =
    navigationSource === DASHBOARD_FILTER_NAVIGATION_DRILLDOWN;
  const [hydratedScope, setHydratedScope] = useState<string | null>(null);
  const storageScope = `${scopeKey}:${isDrilldownNavigation ? "drilldown" : "manual"}`;
  const [scopedSearchTerms, setScopedSearchTerms] = useState<{
    scopeKey: string;
    searchTerms: ProductSearchTerm[];
  }>(() => ({
    scopeKey,
    searchTerms:
      isDrilldownNavigation || !userId
        ? []
        : readProductSearchTerms(module, scopeKey),
  }));
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    queueMicrotask(() => {
      if (cancelled) return;
      setScopedSearchTerms({
        scopeKey,
        searchTerms:
          isDrilldownNavigation || !userId
            ? []
            : readProductSearchTerms(module, scopeKey),
      });
      setHydratedScope(storageScope);
    });
    return () => {
      cancelled = true;
    };
  }, [enabled, isDrilldownNavigation, module, scopeKey, storageScope, userId]);
  const searchTerms = useMemo(
    () =>
      scopedSearchTerms.scopeKey === scopeKey
        ? scopedSearchTerms.searchTerms
        : isDrilldownNavigation || !userId
          ? []
          : readProductSearchTerms(module, scopeKey),
    [isDrilldownNavigation, module, scopeKey, scopedSearchTerms, userId],
  );

  useEffect(() => {
    if (
      !enabled ||
      !userId ||
      hydratedScope !== storageScope ||
      typeof window === "undefined" ||
      isDrilldownNavigation ||
      scopedSearchTerms.scopeKey !== scopeKey
    ) {
      return;
    }

    const storageKey = getProductSearchTermsStorageKey(module, scopeKey);

    try {
      if (scopedSearchTerms.searchTerms.length > 0) {
        window.sessionStorage.setItem(
          storageKey,
          JSON.stringify(scopedSearchTerms.searchTerms),
        );
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Search-term persistence is optional when browser storage is unavailable.
    }
  }, [
    enabled,
    hydratedScope,
    storageScope,
    isDrilldownNavigation,
    module,
    scopeKey,
    scopedSearchTerms,
    userId,
  ]);

  const addSearchTerm = useCallback(
    (term: string, options: OverviewFilterOption[]) => {
      const normalizedTerm = term.trim();

      if (!normalizedTerm) {
        return;
      }

      setScopedSearchTerms((current) => {
        const currentTerms =
          current.scopeKey === scopeKey ? current.searchTerms : searchTerms;
        const existingIndex = currentTerms.findIndex(
          (entry) => entry.term.toLowerCase() === normalizedTerm.toLowerCase(),
        );

        if (existingIndex === -1) {
          return {
            scopeKey,
            searchTerms: [...currentTerms, { term: normalizedTerm, options }],
          };
        }

        return {
          scopeKey,
          searchTerms: currentTerms.map((entry, index) =>
            index === existingIndex ? { term: entry.term, options } : entry,
          ),
        };
      });
    },
    [scopeKey, searchTerms],
  );

  const removeSearchTerm = useCallback(
    (term: string, selectedValues: string[]) => {
      const removedTerm = searchTerms.find((entry) => entry.term === term);

      if (!removedTerm) {
        return selectedValues;
      }

      const remainingTerms = searchTerms.filter((entry) => entry.term !== term);
      const removedValues = new Set(
        removedTerm.options.map((option) => option.value),
      );
      const valuesFromRemainingTerms = new Set(
        remainingTerms.flatMap((entry) =>
          entry.options.map((option) => option.value),
        ),
      );

      setScopedSearchTerms({ scopeKey, searchTerms: remainingTerms });

      return selectedValues.filter(
        (value) =>
          !removedValues.has(value) || valuesFromRemainingTerms.has(value),
      );
    },
    [scopeKey, searchTerms],
  );

  const removeEmptySearchTerms = useCallback(
    (selectedValues: string[]) => {
      const selectedValueSet = new Set(selectedValues);

      setScopedSearchTerms((current) => {
        const currentTerms =
          current.scopeKey === scopeKey ? current.searchTerms : searchTerms;

        return {
          scopeKey,
          searchTerms: currentTerms.filter((entry) =>
            entry.options.some((option) => selectedValueSet.has(option.value)),
          ),
        };
      });
    },
    [scopeKey, searchTerms],
  );

  const clearSearchTerms = useCallback(
    () => setScopedSearchTerms({ scopeKey, searchTerms: [] }),
    [scopeKey],
  );

  const options = useMemo(() => {
    const optionsByValue = new Map<string, OverviewFilterOption>();

    searchTerms.forEach((entry) => {
      entry.options.forEach((option) =>
        optionsByValue.set(option.value, option),
      );
    });

    return Array.from(optionsByValue.values());
  }, [searchTerms]);

  return {
    searchTerms,
    options,
    addSearchTerm,
    removeSearchTerm,
    removeEmptySearchTerms,
    clearSearchTerms,
  };
}

function readPersistedSearchValue(storageKey: string, shouldRestore: boolean) {
  if (typeof window === "undefined" || !shouldRestore) {
    return "";
  }

  try {
    return window.sessionStorage.getItem(storageKey) ?? "";
  } catch {
    return "";
  }
}

function useFilterNavigationSource() {
  const searchParams = useSearchParams();
  return searchParams.get(DASHBOARD_FILTER_NAVIGATION_PARAM);
}

export function usePersistedFilterSearch(
  filterStorageKey: string,
  hasSelectedValues: boolean,
) {
  const userId = useAuthSessionStore((state) => state.currentUser?.id ?? null);
  const storageKey = JSON.stringify([userId, filterStorageKey]);
  const navigationSource = useFilterNavigationSource();
  const isDrilldownNavigation =
    navigationSource === DASHBOARD_FILTER_NAVIGATION_DRILLDOWN;
  const [searchState, setSearchState] = useState(() => ({
    storageKey,
    value: readPersistedSearchValue(
      storageKey,
      Boolean(userId) && hasSelectedValues && !isDrilldownNavigation,
    ),
  }));
  const searchValue =
    searchState.storageKey === storageKey
      ? searchState.value
      : readPersistedSearchValue(
          storageKey,
          Boolean(userId) && hasSelectedValues && !isDrilldownNavigation,
        );
  const setSearchValue = useCallback(
    (value: string) => setSearchState({ storageKey, value }),
    [storageKey],
  );
  const previousNavigationSourceRef = useRef(navigationSource);
  const skipNextPersistenceRef = useRef(false);

  useEffect(() => {
    if (
      navigationSource === DASHBOARD_FILTER_NAVIGATION_DRILLDOWN &&
      previousNavigationSourceRef.current !==
        DASHBOARD_FILTER_NAVIGATION_DRILLDOWN
    ) {
      setSearchValue("");
    } else if (
      previousNavigationSourceRef.current ===
        DASHBOARD_FILTER_NAVIGATION_DRILLDOWN &&
      navigationSource === DASHBOARD_FILTER_NAVIGATION_SIDEBAR
    ) {
      skipNextPersistenceRef.current = true;
      setSearchValue(readPersistedSearchValue(storageKey, hasSelectedValues));
    }

    previousNavigationSourceRef.current = navigationSource;
  }, [hasSelectedValues, navigationSource, storageKey, setSearchValue]);

  useEffect(() => {
    if (!userId || typeof window === "undefined" || isDrilldownNavigation) {
      return;
    }

    if (skipNextPersistenceRef.current) {
      skipNextPersistenceRef.current = false;
      return;
    }

    try {
      if (hasSelectedValues && searchValue) {
        window.sessionStorage.setItem(storageKey, searchValue);
      } else {
        window.sessionStorage.removeItem(storageKey);
      }
    } catch {
      // Search persistence is optional when browser storage is unavailable.
    }
  }, [
    hasSelectedValues,
    isDrilldownNavigation,
    searchValue,
    storageKey,
    userId,
  ]);

  return [searchValue, setSearchValue] as const;
}
