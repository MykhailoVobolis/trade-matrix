"use client";

import {
  startTransition,
  useCallback,
  useDeferredValue,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  ChevronLeftIcon,
  ChevronRightIcon,
  Clock3Icon,
  CloudUploadIcon,
  DatabaseIcon,
  FileSpreadsheetIcon,
  ListFilterIcon,
  LoaderCircleIcon,
  MoreHorizontalIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";

import { useAuthSessionStore } from "@/lib/auth/auth-session-store";
import { ApiError } from "@/lib/api/http-client";
import {
  getRegistryImportPollingInterval,
  getRegistryImportBatchQueryOptions,
  getRegistryImportStatsQueryKey,
  getRegistryImportStatsQueryOptions,
  invalidateRegistryImportAnalyticsQueries,
} from "@/lib/tables/registry-import-query";
import {
  assessTablesUploadFiles,
  deleteRegistryImportRequest,
  getRegistryImportsRequest,
  TABLE_UPLOAD_ACCEPT_ATTRIBUTE,
  prepareTablesUploadPayload,
  type RegistryImportItem,
  type RegistryImportStats,
  type RegistryImportStatus,
  type TablesUploadFileRejection,
  uploadRegistryImportsRequest,
} from "@/lib/tables/tables-api";
import {
  formatMappingCountdown,
  getRegistryMappingStatusAction,
  formatMappingDeadline,
  REGISTRY_IMPORT_RECOMMENDED_REQUIRED_HEADERS,
} from "@/lib/tables/tables-mapping";
import { cn } from "@/lib/utils";
import { AuthInlineMessage } from "@/components/auth/auth-inline-message";
import { RegistryImportMappingDialog } from "@/components/tables/registry-import-mapping-dialog";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const statusOptions: Array<{
  value: RegistryImportStatus;
  label: string;
  icon: typeof CheckCircle2Icon;
  chipClassName: string;
}> = [
  {
    value: "completed",
    label: "Завершено",
    icon: CheckCircle2Icon,
    chipClassName:
      "border-emerald-200/80 bg-emerald-50 text-emerald-700 dark:border-emerald-900/80 dark:bg-emerald-950/40 dark:text-emerald-300",
  },
  {
    value: "processing",
    label: "Обробляється",
    icon: LoaderCircleIcon,
    chipClassName:
      "border-sky-200/80 bg-sky-50 text-sky-700 dark:border-sky-900/80 dark:bg-sky-950/40 dark:text-sky-300",
  },
  {
    value: "queued",
    label: "У черзі",
    icon: LoaderCircleIcon,
    chipClassName:
      "border-amber-200/80 bg-amber-50 text-amber-700 dark:border-amber-900/80 dark:bg-amber-950/40 dark:text-amber-300",
  },
  {
    value: "awaiting_mapping",
    label: "Потрібно зіставити колонки",
    icon: Clock3Icon,
    chipClassName:
      "border-violet-200/80 bg-violet-50 text-violet-700 dark:border-violet-900/80 dark:bg-violet-950/40 dark:text-violet-300",
  },
  {
    value: "failed",
    label: "Помилка",
    icon: AlertCircleIcon,
    chipClassName:
      "border-rose-200/80 bg-rose-50 text-rose-700 dark:border-rose-900/80 dark:bg-rose-950/40 dark:text-rose-300",
  },
];

const tablesPageSizeOptions = [5, 10, 20] as const;
const tablesPaginationStorageKey = "tables-pagination-preferences";
const tablesPaginationChangeEvent = "tables-pagination-preferences-change";
const defaultTablesPaginationPreferences = {
  currentPage: 1,
  pageSize: 5,
} as const;
const defaultTablesPaginationSnapshot = JSON.stringify(
  defaultTablesPaginationPreferences,
);

type TablesPaginationPreferences = {
  currentPage: number;
  pageSize: (typeof tablesPageSizeOptions)[number];
};

function isTablesPageSize(
  value: unknown,
): value is (typeof tablesPageSizeOptions)[number] {
  return tablesPageSizeOptions.some((option) => option === value);
}

function getTablesPaginationSnapshot() {
  try {
    return (
      window.localStorage.getItem(tablesPaginationStorageKey) ??
      defaultTablesPaginationSnapshot
    );
  } catch {
    return defaultTablesPaginationSnapshot;
  }
}

function getServerTablesPaginationSnapshot() {
  return defaultTablesPaginationSnapshot;
}

function parseTablesPaginationSnapshot(
  snapshot: string,
): TablesPaginationPreferences {
  try {
    const parsedValue: unknown = JSON.parse(snapshot);
    if (!parsedValue || typeof parsedValue !== "object") {
      return defaultTablesPaginationPreferences;
    }

    const preferences = parsedValue as Record<string, unknown>;

    return {
      currentPage:
        typeof preferences.currentPage === "number" &&
        Number.isSafeInteger(preferences.currentPage) &&
        preferences.currentPage > 0
          ? preferences.currentPage
          : defaultTablesPaginationPreferences.currentPage,
      pageSize: isTablesPageSize(preferences.pageSize)
        ? preferences.pageSize
        : defaultTablesPaginationPreferences.pageSize,
    };
  } catch {
    return defaultTablesPaginationPreferences;
  }
}

function subscribeToTablesPagination(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(tablesPaginationChangeEvent, callback);

  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(tablesPaginationChangeEvent, callback);
  };
}

function saveTablesPaginationPreferences(
  update:
    | Partial<TablesPaginationPreferences>
    | ((current: TablesPaginationPreferences) => TablesPaginationPreferences),
) {
  const current = parseTablesPaginationSnapshot(getTablesPaginationSnapshot());
  const next =
    typeof update === "function" ? update(current) : { ...current, ...update };

  try {
    window.localStorage.setItem(
      tablesPaginationStorageKey,
      JSON.stringify(next),
    );
    window.dispatchEvent(new Event(tablesPaginationChangeEvent));
  } catch {}
}

function getHydratedSnapshot() {
  return true;
}

function getServerHydratedSnapshot() {
  return false;
}

type TablesUploadMutationResult = {
  items: RegistryImportItem[];
  rejectedFiles: TablesUploadFileRejection[];
  submittedFileCount: number;
  acceptedFileCount: number;
};

type TablesFeedback = {
  variant: "info" | "success" | "error";
  title: string;
  message: string;
  trackedImportIds?: string[];
  trackingStartedAt?: number;
};

function formatUploadRejection(rejection: TablesUploadFileRejection) {
  const reason =
    rejection.reason === "file-too-large"
      ? "перевищує 20 MiB"
      : "має непідтримуване розширення";

  return `${rejection.file.name}: ${reason}`;
}

function getUploadErrorMessage(error: unknown) {
  if (error instanceof ApiError && error.status === 503) {
    return "Зараз приймається інше завантаження. Спробуйте ще раз після його завершення.";
  }

  return error instanceof Error
    ? error.message
    : "Не вдалося завантажити файли.";
}

function getRegistryImportFailureMessage(item: RegistryImportItem) {
  if (item.failureCode === "DUPLICATE_FILE") {
    return "Файл із таким вмістом уже завантажено.";
  }

  if (item.failureCode === "MAPPING_EXPIRED") {
    return "Час на зіставлення колонок минув. Завантажте файл ще раз, щоб розпочати новий імпорт.";
  }

  return item.errorMessage ?? "Backend позначив файл як помилковий.";
}

function getApiRowCount(value: unknown) {
  if (typeof value === "number") {
    return Number.isSafeInteger(value) && value >= 0 ? value : null;
  }

  if (typeof value === "string" && value.trim() !== "") {
    const parsedValue = Number(value);
    return Number.isSafeInteger(parsedValue) && parsedValue >= 0
      ? parsedValue
      : null;
  }

  return null;
}

const rowCountNumberFormatter = new Intl.NumberFormat("uk-UA");

function getCompletedImportRowsMessage(item: RegistryImportItem) {
  if (item.status !== "completed") {
    return null;
  }

  const savedRowCount = getApiRowCount(item.savedRowCount);
  const duplicateRowCount = getApiRowCount(item.duplicateRowCount);
  const rowCount = getApiRowCount(item.rowCount);

  if (savedRowCount === null || duplicateRowCount === null) {
    return null;
  }

  if (
    savedRowCount === 0 &&
    rowCount !== null &&
    rowCount > 0 &&
    duplicateRowCount === rowCount
  ) {
    return `Усі ${rowCountNumberFormatter.format(duplicateRowCount)} рядків уже були в базі; нових записів не додано`;
  }

  return null;
}

function getStatusMeta(status: RegistryImportStatus) {
  return (
    statusOptions.find((option) => option.value === status) ?? statusOptions[0]
  );
}

function formatFileSize(bytes: number) {
  const sizeInMb = bytes / (1024 * 1024);

  if (sizeInMb >= 1) {
    return `${sizeInMb.toFixed(1)} MB`;
  }

  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

function formatImportFileSize(record: RegistryImportItem) {
  if (
    typeof record.fileSizeBytes === "number" &&
    Number.isFinite(record.fileSizeBytes)
  ) {
    return formatFileSize(record.fileSizeBytes);
  }

  if (
    typeof record.fileSizeMb === "number" &&
    Number.isFinite(record.fileSizeMb)
  ) {
    return `${record.fileSizeMb} MB`;
  }

  return "Unknown";
}

function RegistryImportMappingExpiry({
  item,
  dataUpdatedAt,
}: {
  item: RegistryImportItem;
  dataUpdatedAt: number;
}) {
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const intervalId = window.setInterval(() => {
      setNow(Date.now());
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, []);

  if (!item.mappingExpiresAt) {
    return null;
  }

  const remainingSeconds =
    item.mappingRemainingSeconds === null ||
    item.mappingRemainingSeconds === undefined
      ? null
      : Math.max(
          0,
          item.mappingRemainingSeconds -
            Math.max(0, now - dataUpdatedAt) / 1000,
        );

  return (
    <span className="block text-xs leading-5 text-muted-foreground">
      Доступно до {formatMappingDeadline(item.mappingExpiresAt)}
      {remainingSeconds === null
        ? ""
        : ` · залишилось ${formatMappingCountdown(remainingSeconds)}`}
    </span>
  );
}

function formatImportDate(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  }).format(date);
}

function buildVisiblePageNumbers(currentPage: number, totalPages: number) {
  if (totalPages <= 5) {
    return Array.from({ length: totalPages }, (_, index) => index + 1);
  }

  if (currentPage <= 3) {
    return [1, 2, 3, 4, totalPages];
  }

  if (currentPage >= totalPages - 2) {
    return [1, totalPages - 3, totalPages - 2, totalPages - 1, totalPages];
  }

  return [1, currentPage - 1, currentPage, currentPage + 1, totalPages];
}

function StatusChip({
  status,
  count,
  active = false,
  onClick,
}: {
  status: RegistryImportStatus;
  count: number;
  active?: boolean;
  onClick?: () => void;
}) {
  const { label, chipClassName } = getStatusMeta(status);

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        chipClassName,
        active && "ring-2 ring-sidebar-primary/20",
        onClick && "cursor-pointer hover:opacity-90",
      )}
    >
      <span>{label}</span>
      <span
        className={cn(
          "inline-flex min-w-5 items-center justify-center rounded-full px-1.5 py-0.5 text-[11px]",
          "bg-background/75 text-current dark:bg-background/20",
        )}
      >
        {count}
      </span>
    </button>
  );
}

function TableStatusBadge({ status }: { status: RegistryImportStatus }) {
  const { label, icon: Icon, chipClassName } = getStatusMeta(status);

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium",
        chipClassName,
      )}
    >
      <Icon
        className={cn(
          "size-3.5",
          status === "processing" ? "animate-spin" : undefined,
        )}
      />
      {label}
    </span>
  );
}

export function TablesScreen() {
  const queryClient = useQueryClient();
  const accessToken = useAuthSessionStore((state) => state.accessToken);
  const sessionUserId = useAuthSessionStore(
    (state) => state.currentUser?.id ?? null,
  );
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [pendingDeletion, setPendingDeletion] =
    useState<RegistryImportItem | null>(null);
  const [selectedMapping, setSelectedMapping] =
    useState<RegistryImportItem | null>(null);
  const [mappingStatusRecheckVersion, setMappingStatusRecheckVersion] =
    useState(0);
  const [query, setQuery] = useState("");
  const deferredQuery = useDeferredValue(query);
  const [selectedStatus, setSelectedStatus] = useState<
    "all" | RegistryImportStatus
  >("all");
  const paginationSnapshot = useSyncExternalStore(
    subscribeToTablesPagination,
    getTablesPaginationSnapshot,
    getServerTablesPaginationSnapshot,
  );
  const paginationPreferencesLoaded = useSyncExternalStore(
    subscribeToTablesPagination,
    getHydratedSnapshot,
    getServerHydratedSnapshot,
  );
  const { currentPage, pageSize } =
    parseTablesPaginationSnapshot(paginationSnapshot);
  const [feedback, setFeedback] = useState<TablesFeedback | null>(null);

  useEffect(() => {
    if (
      !feedback ||
      feedback.variant === "error" ||
      feedback.trackedImportIds?.length
    ) {
      return;
    }

    const timeoutId = window.setTimeout(() => {
      setFeedback((current) => (current === feedback ? null : current));
    }, 6_000);

    return () => window.clearTimeout(timeoutId);
  }, [feedback]);

  const listFocusReconciliationRef = useRef<Promise<void> | null>(null);
  const listSnapshotRef = useRef<{
    querySignature: string;
    dataUpdatedAt: number;
    selectedMappingId: string | null;
    selectedMappingWasListed: boolean;
  } | null>(null);

  const invalidateAnalyticsQueries = useCallback(async () => {
    await invalidateRegistryImportAnalyticsQueries(queryClient);
  }, [queryClient]);

  const invalidateImportQueries = useCallback(async () => {
    await Promise.all([
      queryClient.invalidateQueries({
        queryKey: ["registry-imports"],
      }),
      queryClient.invalidateQueries({
        queryKey: ["registry-import-stats"],
      }),
    ]);
  }, [queryClient]);

  const invalidateDatabaseDependentQueries = useCallback(async () => {
    await Promise.all([
      invalidateImportQueries(),
      invalidateAnalyticsQueries(),
    ]);
  }, [invalidateAnalyticsQueries, invalidateImportQueries]);

  const normalizedSearch = deferredQuery.trim();
  const importsQueryKey = useMemo(
    () =>
      [
        "registry-imports",
        accessToken,
        currentPage,
        pageSize,
        normalizedSearch,
        selectedStatus,
      ] as const,
    [accessToken, currentPage, normalizedSearch, pageSize, selectedStatus],
  );
  const importsQueryKeySignature = JSON.stringify([
    "registry-imports",
    sessionUserId,
    currentPage,
    pageSize,
    normalizedSearch,
    selectedStatus,
  ]);
  const selectedStatusLabel =
    selectedStatus === "all"
      ? "Усі статуси"
      : getStatusMeta(selectedStatus).label;

  const importsQuery = useQuery({
    queryKey: importsQueryKey,
    queryFn: () => {
      if (!accessToken) {
        throw new Error("Authentication required.");
      }

      return getRegistryImportsRequest({
        accessToken,
        page: currentPage,
        perPage: pageSize,
        search: normalizedSearch || undefined,
        status: selectedStatus === "all" ? undefined : selectedStatus,
      });
    },
    enabled: Boolean(accessToken && paginationPreferencesLoaded),
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: false,
    refetchInterval: (query) => {
      const stats = queryClient.getQueryData<RegistryImportStats>(
        getRegistryImportStatsQueryKey(accessToken),
      );
      const observedStatuses =
        query.state.data?.items.map((item) => item.status) ?? [];

      return getRegistryImportPollingInterval(stats, observedStatuses);
    },
  });

  const statsQuery = useQuery({
    ...getRegistryImportStatsQueryOptions(accessToken),
    refetchInterval: false,
  });
  const refetchStats = statsQuery.refetch;

  const hasActivityInCurrentList = Boolean(
    importsQuery.data?.items.some(
      (item) =>
        item.status === "queued" ||
        item.status === "processing" ||
        item.status === "awaiting_mapping",
    ),
  );
  const previousListActivityRef = useRef<{
    accessToken: string | null;
    hasActivity: boolean;
  }>({ accessToken: null, hasActivity: false });

  useEffect(() => {
    const previous = previousListActivityRef.current;
    const hadActivityForSession =
      previous.accessToken === accessToken && previous.hasActivity;

    previousListActivityRef.current = {
      accessToken,
      hasActivity: hasActivityInCurrentList,
    };

    if (accessToken && (hasActivityInCurrentList || hadActivityForSession)) {
      void refetchStats({ cancelRefetch: false });
    }
  }, [
    accessToken,
    hasActivityInCurrentList,
    importsQuery.dataUpdatedAt,
    refetchStats,
  ]);

  const refetchImports = importsQuery.refetch;

  useEffect(() => {
    if (!accessToken) {
      return;
    }

    const handleWindowFocus = () => {
      if (listFocusReconciliationRef.current) {
        return;
      }

      const task = refetchImports({ cancelRefetch: false }).then(
        () => undefined,
      );

      listFocusReconciliationRef.current = task;
      void task.then(
        () => {
          if (listFocusReconciliationRef.current === task) {
            listFocusReconciliationRef.current = null;
          }
        },
        () => {
          if (listFocusReconciliationRef.current === task) {
            listFocusReconciliationRef.current = null;
          }
        },
      );
    };

    window.addEventListener("focus", handleWindowFocus);
    return () => window.removeEventListener("focus", handleWindowFocus);
  }, [accessToken, refetchImports]);

  const uploadMutation = useMutation({
    mutationFn: async (files: File[]) => {
      if (!accessToken) {
        throw new Error("Authentication required.");
      }

      const assessment = assessTablesUploadFiles(files);

      if (!assessment.valid) {
        const validationMessages = {
          "too-many-files": "Можна завантажити не більше 10 файлів.",
          "total-size-too-large":
            "Сумарний розмір файлів не має перевищувати 50 MiB.",
        } satisfies Record<typeof assessment.requestError, string>;

        throw new Error(validationMessages[assessment.requestError]);
      }

      if (assessment.acceptedFiles.length === 0) {
        return {
          items: [],
          rejectedFiles: assessment.rejectedFiles,
          submittedFileCount: 0,
          acceptedFileCount: 0,
        } satisfies TablesUploadMutationResult;
      }

      const preparedUpload = prepareTablesUploadPayload(
        assessment.acceptedFiles,
      );

      const response = await uploadRegistryImportsRequest({
        formData: preparedUpload.formData,
        accessToken,
      });

      return {
        items: response.items,
        rejectedFiles: assessment.rejectedFiles,
        submittedFileCount: assessment.acceptedFiles.length,
        acceptedFileCount: response.items.filter(
          (item) => item.status !== "failed",
        ).length,
      } satisfies TablesUploadMutationResult;
    },
    retry: false,
    onSuccess: async (result) => {
      setSelectedStatus("all");
      setQuery("");
      saveTablesPaginationPreferences({ currentPage: 1 });

      const failedItems = result.items.filter(
        (item) => item.status === "failed",
      );
      const failureMessages = [
        ...result.rejectedFiles.map(formatUploadRejection),
        ...failedItems.map(
          (item) =>
            `${item.fileName}: ${getRegistryImportFailureMessage(item)}`,
        ),
      ];

      if (result.submittedFileCount > 0 || failureMessages.length > 0) {
        setFeedback({
          variant: failureMessages.length > 0 ? "error" : "success",
          title:
            failureMessages.length > 0
              ? "Результат завантаження"
              : "Файли прийнято в обробку",
          message: [
            result.acceptedFileCount > 0
              ? `${result.acceptedFileCount} файл(ів) передано на обробку.`
              : result.submittedFileCount > 0
                ? "Жоден файл не прийнято в обробку."
                : "Жоден файл не передано на сервер.",
            ...failureMessages,
          ].join(" "),
          trackedImportIds:
            failureMessages.length === 0 && result.acceptedFileCount > 0
              ? result.items
                  .filter((item) => item.status !== "failed")
                  .map((item) => item.id)
              : undefined,
          trackingStartedAt:
            failureMessages.length === 0 && result.acceptedFileCount > 0
              ? Date.now()
              : undefined,
        });
      }

      const invalidations: Promise<void>[] = [];

      if (result.submittedFileCount > 0) {
        invalidations.push(invalidateImportQueries());
      }

      if (result.acceptedFileCount > 0) {
        invalidations.push(invalidateAnalyticsQueries());
      }

      await Promise.all(invalidations);
    },
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string) => {
      if (!accessToken) {
        throw new Error("Authentication required.");
      }

      return deleteRegistryImportRequest({
        id,
        accessToken,
      });
    },
    retry: false,
    onSuccess: async () => {
      if ((importsQuery.data?.items.length ?? 0) === 1 && currentPage > 1) {
        saveTablesPaginationPreferences({ currentPage: currentPage - 1 });
      }

      setPendingDeletion(null);
      setFeedback(null);

      await invalidateDatabaseDependentQueries();
    },
  });

  function handleUploadButtonClick() {
    fileInputRef.current?.click();
  }

  function handleDeleteRecord() {
    if (!pendingDeletion) {
      return;
    }

    deleteMutation.mutate(pendingDeletion.id);
  }

  const closeMappingDialog = useCallback((importId: string) => {
    setSelectedMapping((current) =>
      current?.id === importId ? null : current,
    );
  }, []);

  const handleMappingNotice = useCallback((message: string) => {
    setFeedback({
      variant: "info",
      title: "Статус імпорту оновлено",
      message,
    });
  }, []);

  function handleOpenMapping(record: RegistryImportItem) {
    setFeedback(null);
    setSelectedMapping(record);
  }

  function handleFileSelection(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);

    if (files.length === 0) {
      return;
    }

    uploadMutation.reset();
    deleteMutation.reset();
    setFeedback(null);
    void uploadMutation.mutateAsync(files);
    event.target.value = "";
  }

  const feedbackQuery = useQuery(
    getRegistryImportBatchQueryOptions(
      accessToken,
      feedback?.trackedImportIds ?? [],
      feedback?.trackingStartedAt,
    ),
  );
  const imports = importsQuery.data?.items ?? [];
  useEffect(() => {
    const trackedImportIds = feedback?.trackedImportIds;
    const trackingStartedAt = feedback?.trackingStartedAt;

    if (
      !trackedImportIds?.length ||
      trackingStartedAt === undefined ||
      !feedbackQuery.data ||
      feedbackQuery.dataUpdatedAt <= trackingStartedAt ||
      feedbackQuery.isFetching
    ) {
      return;
    }

    const trackedItems = trackedImportIds.map((id) =>
      feedbackQuery.data.find((item) => item.id === id),
    );

    const resolvedItems = trackedItems.filter(
      (item): item is RegistryImportItem => item !== undefined,
    );
    const duplicateItems = resolvedItems.filter(
      (item) =>
        item.status === "failed" && item.failureCode === "DUPLICATE_FILE",
    );

    if (duplicateItems.length > 0) {
      const timeoutId = window.setTimeout(() => {
        setFeedback((current) =>
          current !== null && current === feedback
            ? {
                ...current,
                variant: "error",
                title: "Результат завантаження",
                message: duplicateItems
                  .map(
                    (item) =>
                      `${item.fileName}: ${getRegistryImportFailureMessage(item)}`,
                  )
                  .join(" "),
                trackedImportIds: undefined,
                trackingStartedAt: undefined,
              }
            : current,
        );
      }, 0);

      return () => window.clearTimeout(timeoutId);
    }

    const hasActiveImports = resolvedItems.some(
      (item) =>
        item.status === "queued" ||
        item.status === "processing" ||
        item.status === "awaiting_mapping",
    );

    if (!hasActiveImports && resolvedItems.length === trackedImportIds.length) {
      const timeoutId = window.setTimeout(() => {
        setFeedback((current) =>
          current !== null && current === feedback ? null : current,
        );
      }, 0);

      return () => window.clearTimeout(timeoutId);
    }
  }, [
    feedback,
    feedbackQuery.data,
    feedbackQuery.dataUpdatedAt,
    feedbackQuery.isFetching,
  ]);

  const visibleFeedback = useMemo(() => {
    const trackedImportIds = feedback?.trackedImportIds;

    if (
      !trackedImportIds?.length ||
      !feedbackQuery.data ||
      feedbackQuery.dataUpdatedAt === 0
    ) {
      return feedback;
    }

    const trackedItems = trackedImportIds.map((id) =>
      feedbackQuery.data.find((item) => item.id === id),
    );

    if (trackedItems.some((item) => !item)) {
      return feedback;
    }

    const resolvedItems = trackedItems.filter(
      (item): item is RegistryImportItem => item !== undefined,
    );
    const duplicateItems = resolvedItems.filter(
      (item) =>
        item.status === "failed" && item.failureCode === "DUPLICATE_FILE",
    );

    if (duplicateItems.length > 0) {
      return {
        variant: "error",
        title: "Результат завантаження",
        message: duplicateItems
          .map(
            (item) =>
              `${item.fileName}: ${getRegistryImportFailureMessage(item)}`,
          )
          .join(" "),
      } satisfies TablesFeedback;
    }

    const hasActiveImports = resolvedItems.some(
      (item) =>
        item.status === "queued" ||
        item.status === "processing" ||
        item.status === "awaiting_mapping",
    );

    if (!hasActiveImports && resolvedItems.length === trackedImportIds.length) {
      return null;
    }

    return feedback;
  }, [feedback, feedbackQuery.data, feedbackQuery.dataUpdatedAt]);

  const selectedMappingId = selectedMapping?.id;
  const selectedMappingLiveItem = imports.find(
    (record) => record.id === selectedMappingId,
  );
  const mappingStatusAction = getRegistryMappingStatusAction(
    selectedMappingLiveItem,
  );
  const selectedMappingIsListed = Boolean(
    selectedMappingId &&
    importsQuery.data?.items.some((record) => record.id === selectedMappingId),
  );
  const totalItems = importsQuery.data?.total ?? 0;
  const totalPages = Math.max(1, Math.ceil(totalItems / pageSize));
  const safeCurrentPage = Math.min(currentPage, totalPages);
  const pageNumbers = buildVisiblePageNumbers(safeCurrentPage, totalPages);
  const pageSummaryStart =
    totalItems === 0 ? 0 : (safeCurrentPage - 1) * pageSize + 1;
  const pageSummaryEnd = Math.min(safeCurrentPage * pageSize, totalItems);
  const stats = statsQuery.data;
  const statusCounts = {
    completed: stats?.completedCount ?? 0,
    processing: stats?.processingCount ?? 0,
    queued: stats?.queuedCount ?? 0,
    awaiting_mapping: stats?.awaitingMappingCount ?? 0,
    failed: stats?.failedCount ?? 0,
  };
  const isStatsLoading = statsQuery.isLoading;
  const isInitialTableLoading =
    !paginationPreferencesLoaded || importsQuery.isLoading;

  useEffect(() => {
    const previousSnapshot = listSnapshotRef.current;
    const hasListResponse = Boolean(
      importsQuery.data && importsQuery.dataUpdatedAt > 0,
    );
    const sameQuery =
      previousSnapshot?.querySignature === importsQueryKeySignature;
    const sameSelectedMapping =
      previousSnapshot?.selectedMappingId === (selectedMappingId ?? null);
    const listResponseChanged =
      previousSnapshot?.dataUpdatedAt !== importsQuery.dataUpdatedAt;

    if (
      hasListResponse &&
      selectedMappingId &&
      !selectedMappingIsListed &&
      sameQuery &&
      sameSelectedMapping &&
      listResponseChanged &&
      previousSnapshot?.selectedMappingWasListed
    ) {
      setMappingStatusRecheckVersion((version) => version + 1);
    }

    listSnapshotRef.current = {
      querySignature: importsQueryKeySignature,
      dataUpdatedAt: importsQuery.dataUpdatedAt,
      selectedMappingId: selectedMappingId ?? null,
      selectedMappingWasListed: selectedMappingIsListed,
    };
  }, [
    importsQuery.data,
    importsQuery.dataUpdatedAt,
    importsQueryKeySignature,
    selectedMappingId,
    selectedMappingIsListed,
  ]);

  useEffect(() => {
    if (!selectedMappingId) return;
    if (mappingStatusAction === "recheck") {
      startTransition(() =>
        setMappingStatusRecheckVersion((version) => version + 1),
      );
    } else if (mappingStatusAction === "close") {
      startTransition(() => closeMappingDialog(selectedMappingId));
    }
  }, [closeMappingDialog, selectedMappingId, mappingStatusAction]);

  useEffect(() => {
    if (importsQuery.data && currentPage > totalPages) {
      saveTablesPaginationPreferences({ currentPage: totalPages });
    }
  }, [currentPage, importsQuery.data, totalPages]);

  return (
    <section className="flex w-full flex-1 flex-col gap-5">
      <Card className="overflow-hidden rounded-xl border border-border/70 bg-card">
        <CardHeader className="flex flex-col gap-5 border-b border-border/70 pb-5 md:flex-row md:items-start md:justify-between">
          <div className="flex items-start gap-4">
            <div className="flex size-14 shrink-0 items-center justify-center rounded-lg bg-sidebar-primary/10 text-sidebar-primary">
              <DatabaseIcon className="size-6" />
            </div>
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-2xl font-semibold tracking-tight">
                  Імпорт даних
                </CardTitle>
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {isStatsLoading
                    ? "Завантажуємо..."
                    : `${stats?.totalFiles ?? 0} файлів`}
                </span>
                <span className="rounded-full bg-muted px-2.5 py-1 text-xs font-medium text-muted-foreground">
                  {isStatsLoading
                    ? "Завантажуємо..."
                    : `${stats?.totalSizeMb?.toFixed(1) ?? "0.0"} MB`}
                </span>
              </div>
              <CardDescription className="max-w-3xl space-y-2 text-sm">
                <p>
                  Завантажте файли XLSX або CSV для імпорту й подальшої обробки.
                  Шукайте за назвою, фільтруйте за статусом і відстежуйте
                  прогрес імпорту в одному місці.
                </p>
                <p>
                  Для автоматичного зіставлення колонок файлу з полями додатка
                  використовуйте рекомендовані заголовки. Якщо система не
                  розпізнає заголовки, ви зможете вручну зіставити колонки з
                  полями або залишити зайві колонки без зіставлення перед
                  продовженням імпорту.
                </p>
                <details className="group/recommended-headers">
                  <summary className="cursor-pointer font-medium text-sidebar-primary underline decoration-sidebar-primary/50 underline-offset-4">
                    Показати рекомендовані назви колонок
                  </summary>
                  <div className="mt-2 space-y-3 rounded-lg border border-border/70 bg-muted/30 p-3 text-foreground">
                    <section>
                      <h3 className="mb-1 font-medium">
                        Обов’язкові колонки (
                        {REGISTRY_IMPORT_RECOMMENDED_REQUIRED_HEADERS.length})
                      </h3>
                      <ul className="grid gap-x-5 gap-y-1 pl-5 text-xs sm:grid-cols-2">
                        {REGISTRY_IMPORT_RECOMMENDED_REQUIRED_HEADERS.map(
                          ({ header }) => (
                            <li key={header} className="list-disc break-words">
                              {header}
                            </li>
                          ),
                        )}
                      </ul>
                    </section>
                    <p className="text-xs text-muted-foreground">
                      Порядок колонок у файлі значення не має.
                    </p>
                  </div>
                </details>
              </CardDescription>
            </div>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept={TABLE_UPLOAD_ACCEPT_ATTRIBUTE}
            multiple
            className="hidden"
            onChange={handleFileSelection}
          />

          <Button
            size="lg"
            className="w-full md:w-auto"
            onClick={handleUploadButtonClick}
            disabled={uploadMutation.isPending || !accessToken}
          >
            {uploadMutation.isPending ? (
              <LoaderCircleIcon className="animate-spin" />
            ) : (
              <CloudUploadIcon />
            )}
            {uploadMutation.isPending ? "Завантажуємо..." : "Завантажити файли"}
          </Button>
        </CardHeader>

        <CardContent className="space-y-4 pt-5">
          {visibleFeedback ? (
            <AuthInlineMessage
              variant={visibleFeedback.variant}
              title={visibleFeedback.title}
            >
              {visibleFeedback.message}
            </AuthInlineMessage>
          ) : null}

          {uploadMutation.error ? (
            <AuthInlineMessage variant="error" title="Помилка завантаження">
              {getUploadErrorMessage(uploadMutation.error)}
            </AuthInlineMessage>
          ) : null}

          {importsQuery.error ? (
            <AuthInlineMessage
              variant="error"
              title="Не вдалося завантажити файли"
            >
              {importsQuery.error.message}
            </AuthInlineMessage>
          ) : null}

          {statsQuery.error ? (
            <AuthInlineMessage
              variant="error"
              title="Не вдалося завантажити зведення"
            >
              {statsQuery.error.message}
            </AuthInlineMessage>
          ) : null}

          {deleteMutation.error ? (
            <AuthInlineMessage variant="error" title="Не вдалося видалити файл">
              {deleteMutation.error.message}
            </AuthInlineMessage>
          ) : null}

          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-1 flex-col gap-3 sm:flex-row">
              <div className="relative flex-1">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    saveTablesPaginationPreferences({ currentPage: 1 });
                  }}
                  placeholder="Пошук файлів..."
                  className="h-10 rounded-lg pl-9"
                  disabled={!accessToken}
                />
              </div>

              <Select
                value={selectedStatus}
                onValueChange={(value) => {
                  setSelectedStatus(value as "all" | RegistryImportStatus);
                  saveTablesPaginationPreferences({ currentPage: 1 });
                }}
              >
                <SelectTrigger
                  className="!h-[2.5625rem] w-72 max-w-full rounded-lg px-3"
                  aria-label="Фільтр за статусом"
                >
                  <span className="flex items-center gap-2">
                    <ListFilterIcon className="size-4 text-muted-foreground" />
                    <SelectValue>{selectedStatusLabel}</SelectValue>
                  </span>
                </SelectTrigger>
                <SelectContent
                  alignItemWithTrigger={false}
                  className="w-max min-w-(--anchor-width) max-w-[calc(100vw-2rem)] p-1"
                >
                  <SelectItem value="all">Усі статуси</SelectItem>
                  {statusOptions.map((status) => (
                    <SelectItem key={status.value} value={status.value}>
                      {status.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="flex flex-wrap gap-2">
            {statusOptions.map((status) => (
              <StatusChip
                key={status.value}
                status={status.value}
                count={statusCounts[status.value]}
                active={selectedStatus === status.value}
                onClick={() => {
                  setSelectedStatus((current) =>
                    current === status.value ? "all" : status.value,
                  );
                  saveTablesPaginationPreferences({ currentPage: 1 });
                }}
              />
            ))}
          </div>

          <div className="overflow-hidden rounded-xl border border-border/70 bg-background">
            <Table>
              <TableHeader className="bg-muted/30">
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-12 px-5">Назва файлу</TableHead>
                  <TableHead className="h-12 px-5">Тип</TableHead>
                  <TableHead className="h-12 px-5">Розмір</TableHead>
                  <TableHead className="h-12 px-5">Статус</TableHead>
                  <TableHead className="h-12 px-5">Завантажено</TableHead>
                  <TableHead className="h-12 w-14 px-5 text-right" />
                </TableRow>
              </TableHeader>
              <TableBody>
                {imports.length > 0 ? (
                  imports.map((record) => {
                    const completedRowsMessage =
                      getCompletedImportRowsMessage(record);

                    return (
                      <TableRow
                        key={record.id}
                        className="border-border/70 bg-background/80"
                      >
                        <TableCell className="px-5 py-4">
                          <div className="flex items-center gap-3">
                            <div className="flex size-9 shrink-0 items-center justify-center rounded-md border border-border/70 bg-muted/40 text-muted-foreground">
                              <FileSpreadsheetIcon className="size-4" />
                            </div>
                            <div className="space-y-1">
                              <span className="block font-medium text-foreground">
                                {record.fileName}
                              </span>
                              {record.status === "awaiting_mapping" ? (
                                <RegistryImportMappingExpiry
                                  item={record}
                                  dataUpdatedAt={importsQuery.dataUpdatedAt}
                                />
                              ) : null}
                              {completedRowsMessage ? (
                                <span className="flex items-start gap-1 text-xs leading-5 text-muted-foreground">
                                  <AlertCircleIcon
                                    aria-hidden="true"
                                    className="mt-0.5 size-3.5 shrink-0"
                                  />
                                  <span>{completedRowsMessage}</span>
                                </span>
                              ) : null}
                              {record.status === "failed" &&
                              (record.errorMessage ||
                                record.failureCode === "DUPLICATE_FILE" ||
                                record.failureCode === "MAPPING_EXPIRED") ? (
                                <span className="block whitespace-normal break-words text-xs leading-5 text-destructive">
                                  {getRegistryImportFailureMessage(record)}
                                </span>
                              ) : null}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell className="px-5 py-4">
                          <span className="inline-flex rounded-full border border-border/70 bg-background px-2.5 py-1 text-xs font-medium text-muted-foreground">
                            {record.fileType}
                          </span>
                        </TableCell>
                        <TableCell className="px-5 py-4 text-muted-foreground">
                          {formatImportFileSize(record)}
                        </TableCell>
                        <TableCell className="px-5 py-4">
                          <TableStatusBadge status={record.status} />
                        </TableCell>
                        <TableCell className="px-5 py-4 text-muted-foreground">
                          {formatImportDate(record.createdAt)}
                        </TableCell>
                        <TableCell className="px-5 py-4 text-right">
                          <DropdownMenu>
                            <DropdownMenuTrigger
                              render={
                                <Button
                                  variant="ghost"
                                  size="icon-sm"
                                  aria-label={`Відкрити дії для ${record.fileName}`}
                                />
                              }
                            >
                              <MoreHorizontalIcon />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent
                              align="end"
                              className="w-max min-w-40"
                            >
                              {record.status === "awaiting_mapping" ? (
                                <DropdownMenuItem
                                  className="whitespace-nowrap"
                                  onClick={() => handleOpenMapping(record)}
                                >
                                  <ListFilterIcon />
                                  Зіставити колонки
                                </DropdownMenuItem>
                              ) : null}
                              <DropdownMenuItem
                                variant="destructive"
                                onClick={() => setPendingDeletion(record)}
                              >
                                <Trash2Icon />
                                Видалити
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    );
                  })
                ) : isInitialTableLoading ? (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={6}
                      className="px-5 py-12 text-center text-sm text-muted-foreground"
                    >
                      Завантажуємо файли...
                    </TableCell>
                  </TableRow>
                ) : (
                  <TableRow className="hover:bg-transparent">
                    <TableCell
                      colSpan={6}
                      className="px-5 py-12 text-center text-sm text-muted-foreground"
                    >
                      Немає таблиць, що відповідають поточному пошуку або
                      статус-фільтру.
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>

            <div className="flex flex-col gap-3 border-t border-border/70 px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-muted-foreground">
                Показано {pageSummaryStart}-{pageSummaryEnd} з {totalItems}{" "}
                файлів
              </p>

              <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
                <div className="flex items-center gap-1">
                  <Button
                    variant="outline"
                    size="icon-sm"
                    disabled={safeCurrentPage === 1}
                    onClick={() =>
                      saveTablesPaginationPreferences((preferences) => ({
                        ...preferences,
                        currentPage: Math.max(1, preferences.currentPage - 1),
                      }))
                    }
                    aria-label="Попередня сторінка"
                  >
                    <ChevronLeftIcon />
                  </Button>

                  {pageNumbers.map((pageNumber, index) => (
                    <div key={pageNumber} className="flex items-center gap-1">
                      {index > 0 && pageNumber - pageNumbers[index - 1] > 1 ? (
                        <span className="px-1 text-xs text-muted-foreground">
                          ...
                        </span>
                      ) : null}
                      <Button
                        variant={
                          pageNumber === safeCurrentPage ? "outline" : "ghost"
                        }
                        size="icon-sm"
                        className={cn(
                          "text-xs",
                          pageNumber === safeCurrentPage &&
                            "border-sidebar-primary bg-background text-foreground shadow-sm dark:border-input dark:bg-input/40 dark:text-foreground dark:hover:bg-input/40",
                        )}
                        onClick={() =>
                          saveTablesPaginationPreferences({
                            currentPage: pageNumber,
                          })
                        }
                      >
                        {pageNumber}
                      </Button>
                    </div>
                  ))}

                  <Button
                    variant="outline"
                    size="icon-sm"
                    disabled={
                      safeCurrentPage === totalPages || totalItems === 0
                    }
                    onClick={() =>
                      saveTablesPaginationPreferences((preferences) => ({
                        ...preferences,
                        currentPage: Math.min(
                          totalPages,
                          preferences.currentPage + 1,
                        ),
                      }))
                    }
                    aria-label="Наступна сторінка"
                  >
                    <ChevronRightIcon />
                  </Button>
                </div>

                <Select
                  value={String(pageSize)}
                  onValueChange={(value) => {
                    const nextPageSize = Number(value);
                    if (isTablesPageSize(nextPageSize)) {
                      saveTablesPaginationPreferences({
                        currentPage: 1,
                        pageSize: nextPageSize,
                      });
                    }
                  }}
                >
                  <SelectTrigger
                    className="h-8 min-w-28 rounded-lg px-3"
                    aria-label="Рядків на сторінку"
                  >
                    <SelectValue>{pageSize} / сторінка</SelectValue>
                  </SelectTrigger>
                  <SelectContent className="p-1">
                    {tablesPageSizeOptions.map((size) => (
                      <SelectItem key={size} value={String(size)}>
                        {size} / сторінка
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
        </CardContent>
      </Card>

      {selectedMapping && accessToken ? (
        <RegistryImportMappingDialog
          key={selectedMapping.id}
          accessToken={accessToken}
          sessionUserId={sessionUserId}
          item={selectedMapping}
          statusRecheckVersion={mappingStatusRecheckVersion}
          onClose={closeMappingDialog}
          onImportStateChanged={invalidateImportQueries}
          onNotice={handleMappingNotice}
        />
      ) : null}

      <Dialog
        open={Boolean(pendingDeletion)}
        onOpenChange={(open) => {
          if (!open) {
            deleteMutation.reset();
            setPendingDeletion(null);
          }
        }}
      >
        <DialogContent
          showCloseButton={false}
          className="max-w-md rounded-xl p-8"
        >
          <DialogHeader className="gap-3">
            <DialogTitle className="text-3xl font-semibold tracking-tight">
              Видалити документ
            </DialogTitle>
            <DialogDescription className="text-sm text-muted-foreground">
              {pendingDeletion
                ? `Це видалить ${pendingDeletion.fileName} зі списку таблиць.`
                : "Це видалить вибраний документ зі списку таблиць."}
            </DialogDescription>
          </DialogHeader>
          <DialogFooter className="mt-3 border-t-0 bg-transparent p-0 sm:grid sm:grid-cols-2 sm:gap-4">
            <Button
              variant="outline"
              size="lg"
              className="px-5"
              onClick={() => {
                deleteMutation.reset();
                setPendingDeletion(null);
              }}
            >
              Скасувати
            </Button>
            <Button
              variant="destructive"
              size="lg"
              className="px-5"
              disabled={deleteMutation.isPending}
              onClick={handleDeleteRecord}
            >
              {deleteMutation.isPending ? "Видаляємо..." : "Видалити"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </section>
  );
}
