"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  CheckIcon,
  ChevronsUpDownIcon,
  LoaderCircleIcon,
  SquareIcon,
  XIcon,
} from "lucide-react";

import type { OverviewFilterOption } from "@/lib/overview/overview-api";
import { OverflowTooltipText } from "@/components/overview/overflow-tooltip-text";
import { Button } from "@/components/ui/button";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
type OverviewSearchableMultiSelectProps = {
  label: string;
  placeholder: string;
  searchHint?:
    "name-or-tax-number" | "uktzed-code" | "buyer-region" | "product-name";
  disabled?: boolean;
  selectedValues: string[];
  selectedLabels?: Record<string, string>;
  options: OverviewFilterOption[];
  isLoading: boolean;
  isError: boolean;
  errorMessage?: string;
  searchValue: string;
  onSearchChange: (value: string) => void;
  onChange: (values: string[]) => void;
  hasMore?: boolean;
  isLoadingMore?: boolean;
  onLoadMore?: () => void;
  isSearchPending?: boolean;
  selectAllCount?: number;
  searchTerms?: string[];
  onRemoveSearchTerm?: (term: string) => void;
  onClearSearchTerms?: () => void;
  clearSearchOnSelectAll?: boolean;
  onSelectAll?: () => Promise<void>;
  selectAllWithoutSearch?: boolean;
  popupMinWidth?: number;
};

function getTriggerLabel({
  selectedValues,
  selectedLabels,
  placeholder,
}: {
  selectedValues: string[];
  selectedLabels?: Record<string, string>;
  placeholder: string;
}) {
  if (selectedValues.length === 0) {
    return placeholder;
  }

  if (selectedValues.length === 1) {
    return selectedLabels?.[selectedValues[0]] ?? selectedValues[0];
  }

  return `${selectedValues.length} обрано`;
}

export function OverviewSearchableMultiSelect({
  label,
  placeholder,
  searchHint,
  disabled = false,
  selectedValues,
  selectedLabels,
  options,
  isLoading,
  isError,
  errorMessage,
  searchValue,
  onSearchChange,
  onChange,
  hasMore = false,
  isLoadingMore = false,
  onLoadMore,
  isSearchPending = false,
  selectAllCount,
  searchTerms = [],
  onRemoveSearchTerm,
  onClearSearchTerms,
  clearSearchOnSelectAll = false,
  onSelectAll,
  selectAllWithoutSearch = false,
  popupMinWidth = 340,
}: OverviewSearchableMultiSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [isSelectingAll, setIsSelectingAll] = useState(false);
  const [selectAllError, setSelectAllError] = useState<string | null>(null);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popupRef = useRef<HTMLDivElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);
  const [popupStyle, setPopupStyle] = useState<{
    top: number;
    left: number;
    width: number;
  } | null>(null);

  const mergedOptions = useMemo(() => {
    const map = new Map<string, OverviewFilterOption>();

    options.forEach((option) => {
      map.set(option.value, option);
    });

    if (searchValue.trim()) {
      return Array.from(map.values());
    }

    if (searchHint === "product-name") {
      return Array.from(map.values());
    }

    selectedValues.forEach((value) => {
      if (!map.has(value)) {
        map.set(value, {
          value,
          label: selectedLabels?.[value] ?? value,
        });
      }
    });

    return Array.from(map.values());
  }, [options, searchHint, searchValue, selectedLabels, selectedValues]);
  const triggerLabel = getTriggerLabel({
    selectedValues,
    selectedLabels,
    placeholder,
  });
  const isPopupOpen = isOpen && !disabled;
  const hasSearchTerms = Boolean(searchValue.trim() || searchTerms.length > 0);
  const showSelectAll = hasSearchTerms || selectAllWithoutSearch;
  const canSelectAll = Boolean(
    onSelectAll &&
    showSelectAll &&
    options.length > 0 &&
    !isLoading &&
    !isLoadingMore &&
    !isSearchPending &&
    !isSelectingAll &&
    (hasMore ||
      options.some((option) => !selectedValues.includes(option.value)) ||
      (clearSearchOnSelectAll && searchValue.trim().length > 0)),
  );

  const handleSelectAll = async () => {
    if (!onSelectAll || !canSelectAll) {
      return;
    }

    setIsSelectingAll(true);
    setSelectAllError(null);

    try {
      await onSelectAll();
      if (clearSearchOnSelectAll) {
        onSearchChange("");
      }
    } catch {
      setSelectAllError("Не вдалося завантажити всі результати пошуку.");
    } finally {
      setIsSelectingAll(false);
    }
  };

  useEffect(() => {
    if (!isPopupOpen && selectedValues.length === 0) {
      onSearchChange("");
    }
  }, [isPopupOpen, onSearchChange, selectedValues.length]);

  useEffect(() => {
    if (!isPopupOpen) {
      return;
    }

    const updatePopupPosition = () => {
      const rect = triggerRef.current?.getBoundingClientRect();

      if (!rect) {
        return;
      }

      const popupWidth = Math.max(rect.width, popupMinWidth);
      const viewportWidth = window.innerWidth;
      const horizontalPadding = 16;
      const nextLeft = Math.min(
        Math.max(horizontalPadding, rect.left),
        viewportWidth - popupWidth - horizontalPadding,
      );

      setPopupStyle({
        top: rect.bottom + 6,
        left: nextLeft,
        width: popupWidth,
      });
    };

    updatePopupPosition();

    const handlePointerDown = (event: PointerEvent) => {
      const target = event.target as Node;

      if (
        !rootRef.current?.contains(target) &&
        !popupRef.current?.contains(target)
      ) {
        setIsOpen(false);
      }
    };

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setIsOpen(false);
      }
    };

    window.addEventListener("resize", updatePopupPosition);
    window.addEventListener("scroll", updatePopupPosition, true);
    window.addEventListener("pointerdown", handlePointerDown);
    window.addEventListener("keydown", handleKeyDown);

    return () => {
      window.removeEventListener("resize", updatePopupPosition);
      window.removeEventListener("scroll", updatePopupPosition, true);
      window.removeEventListener("pointerdown", handlePointerDown);
      window.removeEventListener("keydown", handleKeyDown);
    };
  }, [isPopupOpen, popupMinWidth]);

  const handleListScroll = () => {
    const listElement = listRef.current;

    if (
      !listElement ||
      !isPopupOpen ||
      !hasMore ||
      isLoading ||
      isLoadingMore ||
      !onLoadMore
    ) {
      return;
    }

    const distanceToBottom =
      listElement.scrollHeight -
      listElement.scrollTop -
      listElement.clientHeight;

    if (distanceToBottom <= 48) {
      onLoadMore();
    }
  };

  return (
    <div ref={rootRef} className="relative w-full space-y-2">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        aria-expanded={isOpen}
        onClick={() => {
          if (disabled) {
            return;
          }

          if (!isOpen) {
          }

          setIsOpen((open) => !open);
        }}
        className="block w-full text-left"
      >
        <span className="block w-full">
          <span
            className={`flex h-11 w-full items-center justify-between gap-2 rounded-lg border px-3 text-sm shadow-sm shadow-black/[0.02] transition-colors aria-expanded:border-sidebar-primary/30 aria-expanded:bg-accent/30 ${
              disabled
                ? "cursor-default border-border/60 bg-muted/35 text-muted-foreground"
                : "border-border/70 bg-background text-foreground"
            }`}
          >
            <OverflowTooltipText text={triggerLabel} className="truncate" />
            <ChevronsUpDownIcon className="size-4 shrink-0 text-muted-foreground" />
          </span>
        </span>
      </button>

      {isPopupOpen && popupStyle
        ? createPortal(
            <div
              ref={popupRef}
              className="fixed z-50 rounded-lg bg-popover p-0 text-popover-foreground shadow-md ring-1 ring-foreground/10"
              style={{
                top: popupStyle.top,
                left: popupStyle.left,
                width: popupStyle.width,
              }}
            >
              <Command shouldFilter={false} className="rounded-lg!">
                <div className="relative">
                  <CommandInput
                    value={searchValue}
                    disabled={isSelectingAll}
                    className={searchValue ? "pr-8" : undefined}
                    onValueChange={(value) => {
                      setSelectAllError(null);
                      onSearchChange(value);
                    }}
                    placeholder={
                      searchHint === "name-or-tax-number"
                        ? "Пошук за назвою або ЄДРПОУ..."
                        : searchHint === "uktzed-code"
                          ? "Пошук за кодом УКТЗЕД..."
                          : searchHint === "buyer-region"
                            ? "Пошук за регіоном покупця..."
                            : searchHint === "product-name"
                              ? "Пошук за назвою продукту/номенклатури..."
                              : `Пошук: ${label.toLowerCase()}...`
                    }
                  />
                  {searchValue ? (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon-xs"
                      aria-label="Очистити пошук"
                      title="Очистити пошук"
                      disabled={isSelectingAll}
                      className="absolute right-2 top-[calc(50%+2px)] -translate-y-1/2 text-muted-foreground"
                      onClick={() => {
                        setSelectAllError(null);
                        onSearchChange("");
                      }}
                    >
                      <XIcon />
                    </Button>
                  ) : null}
                </div>
                {searchTerms.length > 0 ? (
                  <div className="mt-3 flex flex-wrap items-center gap-2 px-3 pb-2">
                    <span className="text-xs text-muted-foreground">
                      Запити:
                    </span>
                    {searchTerms.map((term) => (
                      <Button
                        key={term}
                        type="button"
                        variant="secondary"
                        size="sm"
                        className="h-7 gap-1 px-2 text-xs"
                        aria-label={`Прибрати запит ${term}`}
                        onClick={() => onRemoveSearchTerm?.(term)}
                      >
                        {term}
                        <XIcon />
                      </Button>
                    ))}
                  </div>
                ) : null}
                <CommandList
                  ref={listRef}
                  onScroll={handleListScroll}
                  className={isSelectingAll ? "pointer-events-none" : undefined}
                >
                  {isLoading ? (
                    <div className="flex items-center gap-2 px-3 py-6 text-sm text-muted-foreground">
                      <LoaderCircleIcon className="size-4 animate-spin" />
                      Завантажуємо варіанти...
                    </div>
                  ) : null}

                  {!isLoading && isError ? (
                    <div className="px-3 py-6 text-sm text-destructive">
                      {errorMessage || "Не вдалося завантажити варіанти."}
                    </div>
                  ) : null}

                  {!isLoading && !isError ? (
                    <>
                      <CommandEmpty>Нічого не знайдено.</CommandEmpty>
                      <CommandGroup heading="Варіанти">
                        {mergedOptions.map((option) => {
                          const checked = selectedValues.includes(option.value);

                          return (
                            <CommandItem
                              key={option.value}
                              value={`${option.label} ${option.value}`}
                              data-checked={checked}
                              className="items-start gap-3 rounded-md px-3 py-2 data-selected:bg-sidebar-accent data-selected:text-sidebar-accent-foreground"
                              onSelect={() => {
                                onChange(
                                  checked
                                    ? selectedValues.filter(
                                        (value) => value !== option.value,
                                      )
                                    : [...selectedValues, option.value],
                                );
                              }}
                            >
                              <span className="flex size-4 shrink-0 items-center justify-center rounded-[4px] border border-sidebar-primary/30 bg-background">
                                {checked ? (
                                  <CheckIcon className="size-3 text-sidebar-primary" />
                                ) : (
                                  <SquareIcon className="size-3 text-transparent" />
                                )}
                              </span>
                              <span className="min-w-0 flex-1">
                                <OverflowTooltipText
                                  text={option.label}
                                  className="block whitespace-normal break-words leading-snug"
                                />
                                {searchHint === "name-or-tax-number" ? (
                                  <span className="mt-1 block text-xs text-muted-foreground">
                                    ЄДРПОУ:{" "}
                                    {option.value === "0"
                                      ? "Неплатник"
                                      : option.value}
                                  </span>
                                ) : null}
                              </span>
                            </CommandItem>
                          );
                        })}
                      </CommandGroup>

                      {hasMore || isLoadingMore ? (
                        <div className="border-t border-border/70 px-3 py-3">
                          <div className="flex items-center justify-center gap-2 text-sm text-muted-foreground">
                            <LoaderCircleIcon
                              className={`size-4 ${isLoadingMore ? "animate-spin" : ""}`}
                            />
                            <span>
                              {isLoadingMore
                                ? "Завантажуємо ще..."
                                : "Прокрутіть, щоб завантажити ще"}
                            </span>
                          </div>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </CommandList>
              </Command>

              <div className="space-y-1 border-t border-border/70 p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={
                        (selectedValues.length === 0 &&
                          searchTerms.length === 0) ||
                        isSelectingAll
                      }
                      onClick={() => {
                        onChange([]);
                        onClearSearchTerms?.();
                      }}
                    >
                      <XIcon />
                      Очистити
                    </Button>
                    {onSelectAll && showSelectAll && options.length > 0 ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        title="Обрати всі результати пошуку"
                        disabled={!canSelectAll}
                        onClick={() => void handleSelectAll()}
                      >
                        {isSelectingAll ? (
                          <LoaderCircleIcon className="animate-spin" />
                        ) : (
                          <CheckIcon />
                        )}
                        {isSelectingAll
                          ? "Завантажуємо..."
                          : selectAllCount === undefined
                            ? "Обрати всі"
                            : `Обрати всі ${selectAllCount.toLocaleString("uk-UA")}`}
                      </Button>
                    ) : null}
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {selectedValues.length} обрано
                  </span>
                </div>
                {selectAllError ? (
                  <p className="px-1 text-xs text-destructive" role="alert">
                    {selectAllError}
                  </p>
                ) : null}
              </div>
            </div>,
            document.body,
          )
        : null}
    </div>
  );
}
