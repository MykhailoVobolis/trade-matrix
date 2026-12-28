"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  CalendarRangeIcon,
  ChevronDownIcon,
  DownloadIcon,
  FileTextIcon,
  LoaderCircleIcon,
} from "lucide-react";

import { OverviewSearchableMultiSelect } from "@/components/overview/overview-searchable-multi-select";
import {
  usePersistedFilterSearch,
  useProductSearchTerms,
} from "@/components/overview/use-persisted-filter-search";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Switch } from "@/components/ui/switch";
import type {
  OverviewFilterState,
  OverviewFilterValues,
} from "@/lib/overview/overview-url-state";
import { buildProductsFilterOptionsSearchParams } from "@/lib/products/products-api";
import { useProductsFilterOptionsInfiniteQuery } from "@/lib/products/products-query";

type FilterDimension =
  "products" | "uktzed" | "suppliers" | "buyers" | "buyerRegions";

const dependentFilters = [
  {
    key: "supplierTaxNumbers",
    label: "Постачальник",
    placeholder: "Усі постачальники",
    dimension: "suppliers",
    popupMinWidth: 560,
  },
  {
    key: "buyerTaxNumbers",
    label: "Покупець",
    placeholder: "Усі покупці",
    dimension: "buyers",
    popupMinWidth: 560,
  },
  {
    key: "buyerRegionCodes",
    label: "Регіон покупця",
    placeholder: "Усі регіони",
    dimension: "buyerRegions",
  },
] as const;

const productsFilterLabelStorageKeyPrefix = "products-filter-labels";
const productsFilterSearchStorageKeyPrefix = "products-filter-search";

function getFilterLabelStorageKey(dimension: FilterDimension) {
  return `${productsFilterLabelStorageKeyPrefix}:${dimension}`;
}

function readFilterLabelCache(dimension: FilterDimension) {
  if (typeof window === "undefined") {
    return {};
  }

  const rawValue = window.localStorage.getItem(
    getFilterLabelStorageKey(dimension),
  );

  if (!rawValue) {
    return {};
  }

  try {
    const parsedValue = JSON.parse(rawValue);

    if (parsedValue && typeof parsedValue === "object") {
      return parsedValue as Record<string, string>;
    }
  } catch {}

  return {};
}

function formatDateLabel(value: string) {
  if (!value) {
    return "Оберіть дату";
  }

  const [year, month, day] = value.split("-").map(Number);

  if (!year || !month || !day) {
    return value;
  }

  return new Intl.DateTimeFormat("uk-UA", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
  }).format(new Date(year, month - 1, day));
}

function toIsoDate(date: Date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");

  return `${year}-${month}-${day}`;
}

function parseIsoDate(value: string) {
  if (!value) {
    return undefined;
  }

  const [year, month, day] = value.split("-").map(Number);

  if (!year || !month || !day) {
    return undefined;
  }

  const parsedDate = new Date(year, month - 1, day);
  return Number.isNaN(parsedDate.getTime()) ? undefined : parsedDate;
}

function useDebouncedValue<T>(value: T, delayMs = 350) {
  const [debouncedValue, setDebouncedValue] = useState(value);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      setDebouncedValue(value);
    }, delayMs);

    return () => {
      window.clearTimeout(timeoutId);
    };
  }, [delayMs, value]);

  return debouncedValue;
}

function DateRangeFilter({
  label,
  dateFrom,
  dateTo,
  onChange,
}: {
  label: string;
  dateFrom: string;
  dateTo: string;
  onChange: (next: { dateFrom: string; dateTo: string }) => void;
}) {
  const fromDate = parseIsoDate(dateFrom);
  const toDate = parseIsoDate(dateTo);

  return (
    <div className="space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <div className="grid gap-2 sm:grid-cols-2">
        <Popover modal={false}>
          <PopoverTrigger className="block w-full text-left">
            <span className="block">
              <span className="flex h-11 items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 text-sm text-foreground shadow-sm shadow-black/[0.02]">
                <span className="flex min-w-0 items-center gap-2">
                  <CalendarRangeIcon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{formatDateLabel(dateFrom)}</span>
                </span>
                <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
              </span>
            </span>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto p-3">
            <Calendar
              mode="single"
              captionLayout="dropdown"
              defaultMonth={fromDate}
              selected={fromDate}
              endMonth={new Date("2035-12-31")}
              startMonth={new Date("2020-01-01")}
              onSelect={(date) => {
                if (!date) {
                  return;
                }

                const nextDateFrom = toIsoDate(date);
                onChange({
                  dateFrom: nextDateFrom,
                  dateTo: nextDateFrom > dateTo ? nextDateFrom : dateTo,
                });
              }}
              className="rounded-lg border"
            />
          </PopoverContent>
        </Popover>

        <Popover modal={false}>
          <PopoverTrigger className="block w-full text-left">
            <span className="block">
              <span className="flex h-11 items-center justify-between gap-2 rounded-lg border border-border/70 bg-background px-3 text-sm text-foreground shadow-sm shadow-black/[0.02]">
                <span className="flex min-w-0 items-center gap-2">
                  <CalendarRangeIcon className="size-4 shrink-0 text-muted-foreground" />
                  <span className="truncate">{formatDateLabel(dateTo)}</span>
                </span>
                <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
              </span>
            </span>
          </PopoverTrigger>
          <PopoverContent align="start" className="w-auto p-3">
            <Calendar
              mode="single"
              captionLayout="dropdown"
              defaultMonth={toDate}
              selected={toDate}
              endMonth={new Date("2035-12-31")}
              startMonth={new Date("2020-01-01")}
              onSelect={(date) => {
                if (!date) {
                  return;
                }

                const nextDateTo = toIsoDate(date);
                onChange({
                  dateFrom: nextDateTo < dateFrom ? nextDateTo : dateFrom,
                  dateTo: nextDateTo,
                });
              }}
              className="rounded-lg border"
            />
          </PopoverContent>
        </Popover>
      </div>
    </div>
  );
}

function ProductsFilterField({
  filterKey,
  label,
  placeholder,
  dimension,
  popupMinWidth,
  disabled = false,
  enabled = true,
  state,
  accessToken,
  onUpdateFilters,
}: {
  filterKey: keyof Pick<
    OverviewFilterState,
    | "products"
    | "uktzed"
    | "supplierTaxNumbers"
    | "buyerTaxNumbers"
    | "buyerRegionCodes"
  >;
  label: string;
  placeholder: string;
  dimension: FilterDimension;
  popupMinWidth?: number;
  disabled?: boolean;
  enabled?: boolean;
  state: OverviewFilterState;
  accessToken: string | null;
  onUpdateFilters: (patch: Partial<OverviewFilterValues>) => void;
}) {
  const selectedValues = state[filterKey];
  const [searchValue, setSearchValue] = usePersistedFilterSearch(
    `${productsFilterSearchStorageKeyPrefix}:${dimension}`,
    selectedValues.length > 0,
  );
  const [labelCache, setLabelCache] = useState<Record<string, string>>(() =>
    readFilterLabelCache(dimension),
  );
  const debouncedSearchValue = useDebouncedValue(searchValue, 350);
  const optionsState = useMemo(
    () => ({
      ...state,
      [filterKey]: [],
    }),
    [filterKey, state],
  );
  const productSearchScopeKey = buildProductsFilterOptionsSearchParams({
    state,
    dimension: "products",
    page: 1,
    limit: 50,
  }).toString();
  const {
    searchTerms: productSearchTerms,
    options: productSearchOptions,
    addSearchTerm: addProductSearchTerm,
    removeSearchTerm: removeProductSearchTerm,
    removeEmptySearchTerms: removeEmptyProductSearchTerms,
    clearSearchTerms: clearProductSearchTerms,
  } = useProductSearchTerms(
    "products",
    productSearchScopeKey,
    dimension === "products",
  );
  const optionsQuery = useProductsFilterOptionsInfiniteQuery({
    state: optionsState,
    dimension,
    search: debouncedSearchValue,
    limit: 50,
    accessToken,
    enabled:
      enabled &&
      !(
        dimension === "products" &&
        !searchValue.trim() &&
        productSearchTerms.length > 0
      ),
  });
  const optionsScopeKey = buildProductsFilterOptionsSearchParams({
    state: optionsState,
    dimension,
    search: debouncedSearchValue,
    page: 1,
    limit: 50,
  }).toString();
  const optionsScopeKeyRef = useRef(optionsScopeKey);
  useLayoutEffect(() => {
    optionsScopeKeyRef.current = optionsScopeKey;
  }, [optionsScopeKey]);

  const showingProductSearchTerms =
    dimension === "products" &&
    productSearchTerms.length > 0 &&
    !searchValue.trim();
  const isOptionsPending =
    !showingProductSearchTerms &&
    (debouncedSearchValue !== searchValue || optionsQuery.isPlaceholderData);
  const selectAllCount = showingProductSearchTerms
    ? productSearchOptions.length
    : !isOptionsPending
      ? optionsQuery.data?.pages[0]?.total
      : undefined;
  const optionItems = useMemo(
    () =>
      showingProductSearchTerms
        ? productSearchOptions
        : isOptionsPending
          ? []
          : (optionsQuery.data?.pages.flatMap((page) => page.items) ?? []),
    [
      showingProductSearchTerms,
      productSearchOptions,
      isOptionsPending,
      optionsQuery.data?.pages,
    ],
  );
  const fetchNextOptionsPage = optionsQuery.fetchNextPage;
  const hasNextOptionsPage = optionsQuery.hasNextPage ?? false;

  const selectedLabels = useMemo(() => {
    const labels: Record<string, string> = {};

    selectedValues.forEach((value) => {
      const matchedOption = optionItems.find((item) => item.value === value);
      const resolvedLabel =
        dimension === "buyerRegions" && value.toLowerCase() === "unknown"
          ? "Не визначено"
          : (matchedOption?.label ?? labelCache[value]);

      if (resolvedLabel) {
        labels[value] = resolvedLabel;
      }
    });

    return labels;
  }, [dimension, labelCache, optionItems, selectedValues]);

  const handleChange = useCallback(
    (values: string[]) => {
      setLabelCache((current) => {
        const next = { ...current };

        optionItems.forEach((item) => {
          if (values.includes(item.value)) {
            next[item.value] = item.label;
          }
        });

        return next;
      });

      onUpdateFilters({
        [filterKey]: values,
      } as Partial<OverviewFilterValues>);

      if (dimension === "products") {
        removeEmptyProductSearchTerms(values);

        if (
          searchValue.trim() &&
          !optionsQuery.hasNextPage &&
          optionItems.length > 0 &&
          optionItems.every((item) => values.includes(item.value))
        ) {
          addProductSearchTerm(searchValue, optionItems);
          setSearchValue("");
        }
      }
    },
    [
      dimension,
      filterKey,
      onUpdateFilters,
      optionItems,
      optionsQuery.hasNextPage,
      addProductSearchTerm,
      removeEmptyProductSearchTerms,
      searchValue,
      setSearchValue,
    ],
  );

  const handleSelectAll = useCallback(async () => {
    const requestedScopeKey = optionsScopeKey;
    let allOptions = optionItems;
    let hasNextPage = !showingProductSearchTerms && hasNextOptionsPage;

    while (hasNextPage) {
      const result = await fetchNextOptionsPage();

      if (!result.data || result.isFetchNextPageError) {
        throw result.error ?? new Error("Failed to load all filter options.");
      }

      if (optionsScopeKeyRef.current !== requestedScopeKey) {
        throw new Error("Filter scope changed.");
      }
      allOptions = result.data.pages.flatMap((page) => page.items);
      hasNextPage = result.hasNextPage;
    }

    if (optionsScopeKeyRef.current !== requestedScopeKey) {
      throw new Error("Filter scope changed.");
    }

    const uniqueOptions = Array.from(
      new Map(allOptions.map((option) => [option.value, option])).values(),
    );

    if (dimension === "products" && searchValue.trim()) {
      addProductSearchTerm(searchValue, uniqueOptions);
    }

    setLabelCache((current) => {
      const next = { ...current };
      uniqueOptions.forEach((item) => {
        next[item.value] = item.label;
      });
      return next;
    });
    handleChange([
      ...new Set([
        ...selectedValues,
        ...uniqueOptions.map((item) => item.value),
      ]),
    ]);
  }, [
    fetchNextOptionsPage,
    handleChange,
    hasNextOptionsPage,
    showingProductSearchTerms,
    dimension,
    optionItems,
    optionsScopeKey,
    addProductSearchTerm,
    searchValue,
    selectedValues,
  ]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }

    window.localStorage.setItem(
      getFilterLabelStorageKey(dimension),
      JSON.stringify(labelCache),
    );
  }, [dimension, labelCache]);

  return (
    <OverviewSearchableMultiSelect
      label={label}
      placeholder={placeholder}
      searchHint={
        dimension === "buyers" || dimension === "suppliers"
          ? "name-or-tax-number"
          : dimension === "uktzed"
            ? "uktzed-code"
            : dimension === "buyerRegions"
              ? "buyer-region"
              : dimension === "products"
                ? "product-name"
                : undefined
      }
      disabled={disabled}
      selectedValues={selectedValues}
      selectedLabels={selectedLabels}
      options={optionItems}
      selectAllCount={selectAllCount}
      isLoading={optionsQuery.isLoading || isOptionsPending}
      isError={Boolean(optionsQuery.error)}
      errorMessage={optionsQuery.error?.message}
      searchValue={searchValue}
      onSearchChange={setSearchValue}
      isSearchPending={isOptionsPending}
      searchTerms={
        dimension === "products"
          ? productSearchTerms.map((entry) => entry.term)
          : []
      }
      onRemoveSearchTerm={
        dimension === "products"
          ? (term) => {
              handleChange(removeProductSearchTerm(term, selectedValues));
            }
          : undefined
      }
      onClearSearchTerms={
        dimension === "products" ? clearProductSearchTerms : undefined
      }
      clearSearchOnSelectAll={dimension === "products"}
      onChange={handleChange}
      onSelectAll={
        dimension === "products" || dimension === "uktzed"
          ? handleSelectAll
          : undefined
      }
      hasMore={showingProductSearchTerms ? false : optionsQuery.hasNextPage}
      isLoadingMore={optionsQuery.isFetchingNextPage}
      popupMinWidth={popupMinWidth}
      onLoadMore={() => {
        void optionsQuery.fetchNextPage();
      }}
    />
  );
}

export function ProductsFilters({
  state,
  accessToken,
  onUpdateFilters,
  onResetFilters,
  onExportPdf,
  isPdfExportPending,
  isPdfExportDisabled = false,
}: {
  state: OverviewFilterState;
  accessToken: string | null;
  onUpdateFilters: (patch: Partial<OverviewFilterValues>) => void;
  onResetFilters: () => void;
  onExportPdf: () => void;
  isPdfExportPending: boolean;
  isPdfExportDisabled?: boolean;
}) {
  const hasPrimarySelection =
    state.products.length > 0 || state.uktzed.length > 0;
  const hasActiveFilters =
    state.products.length > 0 ||
    state.uktzed.length > 0 ||
    state.supplierTaxNumbers.length > 0 ||
    state.buyerTaxNumbers.length > 0 ||
    state.buyerRegionCodes.length > 0 ||
    state.timeGrain.length > 0 ||
    state.comparisonMode !== "PREVIOUS_PERIOD" ||
    state.compareDateFrom.length > 0 ||
    state.compareDateTo.length > 0;

  function resetSecondaryFiltersIfNeeded(
    patch: Partial<OverviewFilterValues>,
  ): Partial<OverviewFilterValues> {
    const nextProducts = patch.products ?? state.products;
    const nextUktzed = patch.uktzed ?? state.uktzed;
    const hasPrimaryFilters = nextProducts.length > 0 || nextUktzed.length > 0;

    if (hasPrimaryFilters) {
      return patch;
    }

    return {
      ...patch,
      supplierTaxNumbers: [],
      buyerTaxNumbers: [],
      buyerRegionCodes: [],
    };
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-col gap-3 xl:flex-row xl:items-start xl:justify-between">
        <div className="grid gap-3 md:grid-cols-[minmax(240px,320px)_minmax(260px,360px)] xl:flex xl:flex-wrap xl:items-start">
          <DateRangeFilter
            label="Період"
            dateFrom={state.dateFrom}
            dateTo={state.dateTo}
            onChange={({ dateFrom, dateTo }) =>
              onUpdateFilters({
                dateFrom,
                dateTo,
              })
            }
          />

          <div className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              Порівняння
            </p>
            <div className="flex min-h-11 items-center justify-between gap-3 rounded-lg border border-border/70 bg-background px-3 py-2.5 shadow-sm shadow-black/[0.02]">
              <div className="space-y-0.5">
                <p className="text-sm text-foreground">
                  Той самий вибраний період, попередній рік
                </p>
              </div>
              <Switch
                checked={state.comparisonMode === "PREVIOUS_PERIOD"}
                onCheckedChange={(checked) =>
                  onUpdateFilters({
                    comparisonMode: checked ? "PREVIOUS_PERIOD" : "NONE",
                    compareDateFrom: "",
                    compareDateTo: "",
                  })
                }
              />
            </div>
          </div>
        </div>

        <div className="flex flex-wrap gap-2">
          <Button
            variant="outline"
            className="px-3 shadow-sm shadow-black/[0.02]"
            disabled={!hasActiveFilters}
            onClick={onResetFilters}
          >
            Очистити фільтри
          </Button>
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  className="px-3 shadow-sm shadow-black/[0.02]"
                  disabled={isPdfExportPending || isPdfExportDisabled}
                >
                  {isPdfExportPending ? (
                    <span
                      className="inline-flex animate-spin"
                      style={{
                        animationDuration: "0.9s",
                        animationTimingFunction: "linear",
                        willChange: "transform",
                      }}
                    >
                      <LoaderCircleIcon />
                    </span>
                  ) : (
                    <DownloadIcon />
                  )}
                  {isPdfExportPending ? "Експорт PDF" : "Експорт"}
                  <ChevronDownIcon className="size-4 text-current/75" />
                </Button>
              }
            />
            <DropdownMenuContent
              align="end"
              className="min-w-40"
              sideOffset={8}
            >
              <DropdownMenuItem
                disabled={isPdfExportPending || isPdfExportDisabled}
                onClick={onExportPdf}
              >
                <FileTextIcon className="size-4" />
                PDF
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        </div>
      </div>

      <div className="dashboard-filter-grid grid gap-2.5 lg:grid-cols-2 xl:grid-cols-3">
        <ProductsFilterField
          filterKey="products"
          label="Продукт / Номенклатура"
          placeholder="Усі продукти"
          dimension="products"
          popupMinWidth={620}
          state={state}
          accessToken={accessToken}
          onUpdateFilters={(patch) =>
            onUpdateFilters(resetSecondaryFiltersIfNeeded(patch))
          }
        />
        <ProductsFilterField
          filterKey="uktzed"
          label="УКТЗЕД"
          placeholder="Усі УКТЗЕД"
          dimension="uktzed"
          state={state}
          accessToken={accessToken}
          onUpdateFilters={(patch) =>
            onUpdateFilters(resetSecondaryFiltersIfNeeded(patch))
          }
        />
        {dependentFilters.map((filter) => (
          <ProductsFilterField
            key={filter.key}
            filterKey={filter.key}
            label={filter.label}
            placeholder={filter.placeholder}
            dimension={filter.dimension}
            popupMinWidth={
              "popupMinWidth" in filter ? filter.popupMinWidth : undefined
            }
            disabled={!hasPrimarySelection}
            enabled={hasPrimarySelection}
            state={state}
            accessToken={accessToken}
            onUpdateFilters={onUpdateFilters}
          />
        ))}
      </div>

      {!hasPrimarySelection ? (
        <div className="rounded-md border border-border/70 bg-muted/15 px-3.5 py-3 text-sm text-muted-foreground">
          Оберіть один або кілька продуктів чи кодів УКТЗЕД, щоб відкрити решту
          фільтрів.
        </div>
      ) : null}
    </div>
  );
}
