"use client";

import {
  startTransition,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  AlertCircleIcon,
  CheckCircle2Icon,
  Clock3Icon,
  LoaderCircleIcon,
  RefreshCwIcon,
} from "lucide-react";

import { AuthInlineMessage } from "@/components/auth/auth-inline-message";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { ApiError } from "@/lib/api/http-client";
import {
  confirmRegistryImportMappingRequest,
  getRegistryImportMappingRequest,
  type RegistryImportItem,
  type RegistryImportMappingResponse,
  type RegistryImportMappingTarget,
} from "@/lib/tables/tables-api";
import {
  buildRegistryImportMappingPayload,
  formatMappingCountdown,
  formatMappingDeadline,
  getRegistryImportMappingContextSignature,
  getRegistryImportMappingPolicyMismatch,
  initializeRegistryImportMappingDraft,
  isRegistryImportMappingTarget,
  REGISTRY_IMPORT_MAPPING_TARGETS,
  validateRegistryImportMappingDraft,
  type RegistryImportMappingDraft,
} from "@/lib/tables/tables-mapping";

type RegistryImportMappingDialogProps = {
  accessToken: string;
  sessionUserId: string | null;
  item: RegistryImportItem;
  statusRecheckVersion: number;
  onClose: (importId: string) => void;
  onImportStateChanged: () => Promise<void>;
  onNotice: (message: string) => void;
};

type MappingContextVersion = {
  importId: string;
  revision: number;
  signature: string;
};

type MappingReconciliationResult = "updated" | "terminal" | "error";

const mappingQueryKey = (accessToken: string, importId: string) => [
  "registry-import-mapping",
  accessToken,
  importId,
];

function shouldRetryMappingQuery(failureCount: number, error: unknown) {
  if (error instanceof ApiError) {
    if (error.status < 500) {
      return false;
    }

    return failureCount < 2;
  }

  return failureCount < 2;
}

function getErrorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

function getErrorStatus(error: unknown) {
  return error instanceof ApiError ? error.status : null;
}

function formatSourceColumnOption({
  header,
  sourceColumnIndex,
}: {
  header: string;
  sourceColumnIndex: number;
}) {
  const displayHeader = header.trim() || "Без заголовка";
  return `${displayHeader} · стовпець ${sourceColumnIndex + 1}`;
}

function getMappingContextVersion(
  context: RegistryImportMappingResponse,
): MappingContextVersion {
  return {
    importId: context.importId,
    revision: context.revision,
    signature: getRegistryImportMappingContextSignature(context),
  };
}

function isSameMappingContextVersion(
  left: MappingContextVersion,
  right: MappingContextVersion,
) {
  return (
    left.importId === right.importId &&
    left.revision === right.revision &&
    left.signature === right.signature
  );
}

export function RegistryImportMappingDialog({
  accessToken,
  sessionUserId,
  item,
  statusRecheckVersion,
  onClose,
  onImportStateChanged,
  onNotice,
}: RegistryImportMappingDialogProps) {
  const queryClient = useQueryClient();
  const queryKey = useMemo(
    () => mappingQueryKey(accessToken, item.id),
    [accessToken, item.id],
  );
  const [draft, setDraft] = useState<RegistryImportMappingDraft>({});
  const [reviewedContextVersion, setReviewedContextVersion] =
    useState<MappingContextVersion | null>(null);
  const [countdown, setCountdown] = useState<{
    seconds: number;
    dataUpdatedAt: number;
  } | null>(null);
  const [expired, setExpired] = useState(false);
  const [isReconciling, setIsReconciling] = useState(false);
  const [isConfirmationInFlight, setIsConfirmationInFlight] = useState(false);
  const [localMessage, setLocalMessage] = useState<string | null>(null);
  const contextVersionRef = useRef<MappingContextVersion | null>(null);
  const reconciliationPromiseRef =
    useRef<Promise<MappingReconciliationResult> | null>(null);
  const expiryCheckKeyRef = useRef<string | null>(null);
  const confirmationInFlightRef = useRef(false);
  const pendingStatusRecheckRef = useRef(false);
  const sessionUserIdRef = useRef(sessionUserId);
  const sessionQueryKeyRef = useRef(queryKey);
  const statusRecheckVersionRef = useRef(statusRecheckVersion);
  const terminalErrorHandledRef = useRef<string | null>(null);
  const remainingAnchorRef = useRef<{
    seconds: number;
    capturedAt: number;
    dataUpdatedAt: number;
  } | null>(null);

  const mappingQuery = useQuery({
    queryKey,
    queryFn: () =>
      getRegistryImportMappingRequest({
        id: item.id,
        accessToken,
      }),
    enabled: Boolean(accessToken) && !expired,
    retry: shouldRetryMappingQuery,
    refetchInterval: false,
    refetchOnWindowFocus: false,
    refetchIntervalInBackground: false,
  });

  const context = mappingQuery.data;
  const terminalGetErrorStatus = getErrorStatus(mappingQuery.error);
  const isExpired = expired || terminalGetErrorStatus === 410;
  const currentContextVersion = context
    ? getMappingContextVersion(context)
    : null;
  const contextReviewRequired = Boolean(
    currentContextVersion &&
    reviewedContextVersion &&
    !isSameMappingContextVersion(currentContextVersion, reviewedContextVersion),
  );
  const refetchMappingContext = mappingQuery.refetch;
  const mappingError = mappingQuery.error;

  const reconcileMappingContext = useCallback(async () => {
    if (expired || getErrorStatus(mappingError) === 410) {
      return "terminal" as const;
    }

    if (reconciliationPromiseRef.current) {
      return reconciliationPromiseRef.current;
    }

    setIsReconciling(true);

    const task = refetchMappingContext({ cancelRefetch: false }).then(
      (result): MappingReconciliationResult => {
        if (result.data) {
          return "updated";
        }

        const status = getErrorStatus(result.error);

        return status === 404 || status === 409 || status === 410
          ? "terminal"
          : "error";
      },
    );
    reconciliationPromiseRef.current = task;

    try {
      return await task;
    } finally {
      if (reconciliationPromiseRef.current === task) {
        reconciliationPromiseRef.current = null;
        setIsReconciling(false);
      }
    }
  }, [expired, mappingError, refetchMappingContext]);

  useEffect(() => {
    if (statusRecheckVersionRef.current === statusRecheckVersion) {
      return;
    }

    statusRecheckVersionRef.current = statusRecheckVersion;

    if (confirmationInFlightRef.current) {
      pendingStatusRecheckRef.current = true;
      return;
    }

    void reconcileMappingContext();
  }, [reconcileMappingContext, statusRecheckVersion]);

  useEffect(() => {
    if (!context || mappingQuery.dataUpdatedAt === 0) {
      return;
    }

    const nextVersion = getMappingContextVersion(context);
    const previousVersion = contextVersionRef.current;

    if (!previousVersion || previousVersion.importId !== nextVersion.importId) {
      setDraft(initializeRegistryImportMappingDraft(context));
      setReviewedContextVersion(nextVersion);
      setLocalMessage(null);
    } else if (!isSameMappingContextVersion(previousVersion, nextVersion)) {
      setDraft(initializeRegistryImportMappingDraft(context));
      setLocalMessage(
        "Зіставлення на сервері змінилося. Перевірте актуальні призначення перед підтвердженням.",
      );
    }

    contextVersionRef.current = nextVersion;
  }, [context, mappingQuery.dataUpdatedAt]);

  useEffect(() => {
    if (!context || mappingQuery.dataUpdatedAt === 0) {
      return;
    }

    const capturedAt = performance.now();
    const initialSeconds = Math.max(0, context.remainingSeconds);
    const expiryCheckKey = `${context.importId}:${context.revision}:${context.mappingExpiresAt}`;

    if (initialSeconds === 0) {
      expiryCheckKeyRef.current = expiryCheckKey;
    } else if (expiryCheckKeyRef.current === expiryCheckKey) {
      expiryCheckKeyRef.current = null;
    }

    remainingAnchorRef.current = {
      seconds: initialSeconds,
      capturedAt,
      dataUpdatedAt: mappingQuery.dataUpdatedAt,
    };

    const intervalId = window.setInterval(() => {
      const elapsedSeconds = (performance.now() - capturedAt) / 1000;
      setCountdown({
        seconds: Math.max(0, initialSeconds - elapsedSeconds),
        dataUpdatedAt: mappingQuery.dataUpdatedAt,
      });
    }, 1000);

    return () => window.clearInterval(intervalId);
  }, [context, mappingQuery.dataUpdatedAt]);

  const remainingSeconds = context
    ? countdown?.dataUpdatedAt === mappingQuery.dataUpdatedAt
      ? countdown.seconds
      : Math.max(0, context.remainingSeconds)
    : null;

  useEffect(() => {
    if (!context || remainingSeconds === null || remainingSeconds > 0) {
      return;
    }

    if (confirmationInFlightRef.current) {
      return;
    }

    const checkKey = `${context.importId}:${context.revision}:${context.mappingExpiresAt}`;

    if (expiryCheckKeyRef.current === checkKey) {
      return;
    }

    expiryCheckKeyRef.current = checkKey;
    void reconcileMappingContext();
  }, [context, reconcileMappingContext, remainingSeconds]);

  useEffect(() => {
    if (
      terminalGetErrorStatus !== 404 &&
      terminalGetErrorStatus !== 409 &&
      terminalGetErrorStatus !== 410
    ) {
      terminalErrorHandledRef.current = null;
      return;
    }

    const errorKey = `${terminalGetErrorStatus}:${mappingQuery.errorUpdatedAt}`;

    if (terminalErrorHandledRef.current === errorKey) {
      return;
    }

    terminalErrorHandledRef.current = errorKey;

    if (terminalGetErrorStatus === 404 || terminalGetErrorStatus === 409) {
      onNotice(
        terminalGetErrorStatus === 404
          ? "Файл більше недоступний або його видалено. Список імпортів оновлено."
          : "Файл уже оброблено або його статус змінився. Список імпортів оновлено.",
      );
      void onImportStateChanged();
      queryClient.removeQueries({ queryKey, exact: true });
      onClose(item.id);
    }

    if (terminalGetErrorStatus === 410) {
      startTransition(() => {
        setExpired(true);
        setDraft({});
        setReviewedContextVersion(null);
      });
      void onImportStateChanged();
      queryClient.removeQueries({ queryKey, exact: true });
    }
  }, [
    item.id,
    onClose,
    onImportStateChanged,
    onNotice,
    queryClient,
    queryKey,
    terminalGetErrorStatus,
    mappingQuery.errorUpdatedAt,
  ]);

  const confirmMutation = useMutation({
    mutationFn: (payload: {
      revision: number;
      assignments: Array<{
        field: RegistryImportMappingTarget;
        sourceColumnIndex: number;
      }>;
    }) =>
      confirmRegistryImportMappingRequest({
        id: item.id,
        payload,
        accessToken,
      }),
    retry: false,
    onSuccess: async () => {
      queryClient.removeQueries({ queryKey, exact: true });
      await onImportStateChanged();
      onClose(item.id);
    },
  });

  useEffect(() => {
    const userChanged = sessionUserIdRef.current !== sessionUserId;

    if (sessionQueryKeyRef.current !== queryKey) {
      queryClient.removeQueries({
        queryKey: sessionQueryKeyRef.current,
        exact: true,
      });
      sessionQueryKeyRef.current = queryKey;
    }

    if (!userChanged) {
      return;
    }

    sessionUserIdRef.current = sessionUserId;
    onClose(item.id);
  }, [item.id, onClose, queryClient, queryKey, sessionUserId]);

  const visibleFields = useMemo(() => {
    if (!context) {
      return [];
    }

    return context.fields.filter(
      ({ field, required }) =>
        required && isRegistryImportMappingTarget(field),
    );
  }, [context]);

  const validation = useMemo(
    () => (context ? validateRegistryImportMappingDraft(context, draft) : null),
    [context, draft],
  );
  const policyMismatch = context
    ? context.importId !== item.id ||
      getRegistryImportMappingPolicyMismatch(context)
    : false;
  const isRefreshing =
    isReconciling || (mappingQuery.isFetching && !mappingQuery.isPending);
  const roundedRemainingSeconds =
    remainingSeconds === null ? null : Math.ceil(remainingSeconds);
  const isDeadlineReached = roundedRemainingSeconds === 0;
  const canConfirm = Boolean(
    context &&
    validation?.valid &&
    !contextReviewRequired &&
    !policyMismatch &&
    !mappingQuery.isError &&
    !isDeadlineReached &&
    !isExpired &&
    !confirmMutation.isPending &&
    !isConfirmationInFlight &&
    !isRefreshing,
  );

  function handleClose() {
    queryClient.removeQueries({ queryKey, exact: true });
    onClose(item.id);
  }

  function hasDeadlineReachedNow() {
    const anchor = remainingAnchorRef.current;

    if (anchor) {
      return (
        anchor.seconds - (performance.now() - anchor.capturedAt) / 1000 <= 0
      );
    }

    return context?.remainingSeconds === 0 || remainingSeconds === 0;
  }

  async function handleConfirm() {
    if (!context || !canConfirm || confirmationInFlightRef.current) {
      return;
    }

    const payload = buildRegistryImportMappingPayload(context, draft);

    if (!payload) {
      return;
    }

    confirmMutation.reset();
    setLocalMessage(null);
    confirmationInFlightRef.current = true;
    setIsConfirmationInFlight(true);
    let succeeded = false;
    let serverReportedExpiry = false;
    let reconciledAfterError = false;

    try {
      await confirmMutation.mutateAsync(payload);
      succeeded = true;
    } catch (error) {
      const status = getErrorStatus(error);

      if (status === 410) {
        serverReportedExpiry = true;
        setExpired(true);
        setDraft({});
        setReviewedContextVersion(null);
        queryClient.removeQueries({ queryKey, exact: true });
        await onImportStateChanged();
        return;
      }

      if (
        status === 404 ||
        status === 409 ||
        status === null ||
        status >= 500
      ) {
        const reconciliationResult = await reconcileMappingContext();
        reconciledAfterError = true;

        if (status === 409 && reconciliationResult !== "terminal") {
          await onImportStateChanged();
        }
      }
    } finally {
      try {
        if (
          !succeeded &&
          !serverReportedExpiry &&
          !reconciledAfterError &&
          context &&
          hasDeadlineReachedNow()
        ) {
          const checkKey = `${context.importId}:${context.revision}:${context.mappingExpiresAt}`;

          if (expiryCheckKeyRef.current !== checkKey) {
            expiryCheckKeyRef.current = checkKey;
            await reconcileMappingContext();
            reconciledAfterError = true;
          }
        }
      } finally {
        confirmationInFlightRef.current = false;
        setIsConfirmationInFlight(false);

        const shouldReconcileAfterFailure =
          pendingStatusRecheckRef.current &&
          !succeeded &&
          !serverReportedExpiry &&
          !reconciledAfterError;
        pendingStatusRecheckRef.current = false;

        if (shouldReconcileAfterFailure) {
          await reconcileMappingContext();
        }
      }
    }
  }

  function handleDraftChange(
    field: RegistryImportMappingTarget,
    value: string | null,
  ) {
    confirmMutation.reset();
    const selectedSourceColumnIndex =
      value === null || value === "__unassigned" ? null : Number(value);

    setDraft((previous) => ({
      ...previous,
      [field]: selectedSourceColumnIndex,
    }));
  }

  const queryErrorStatus = getErrorStatus(mappingQuery.error);
  const queryErrorMessage = mappingQuery.error
    ? getErrorMessage(mappingQuery.error, "Не вдалося отримати зіставлення.")
    : null;
  const selectedMappingErrorIsTerminal =
    queryErrorStatus === 404 ||
    queryErrorStatus === 409 ||
    queryErrorStatus === 410;

  return (
    <Dialog open onOpenChange={(open) => !open && handleClose()}>
      <DialogContent
        showCloseButton
        className={`flex ${context && !isExpired ? "h-[min(90dvh,48rem)]" : "h-auto"} max-h-[calc(100dvh-1rem)] max-w-[calc(100%-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-6xl`}
      >
        <DialogHeader className="gap-2 px-5 pt-5 sm:px-6 sm:pt-6">
          <div className="flex flex-wrap items-start justify-between gap-3 pr-8">
            <div className="min-w-0 space-y-2">
              <DialogTitle className="text-xl font-semibold tracking-tight">
                Зіставлення колонок
              </DialogTitle>
              <DialogDescription className="break-words">
                {item.fileName}
              </DialogDescription>
            </div>
            {context && !isExpired ? (
              <div
                className="flex shrink-0 items-center gap-2 rounded-lg border border-border/70 bg-muted/30 px-3 py-2 text-sm"
                aria-live="off"
              >
                <Clock3Icon className="size-4 text-muted-foreground" />
                <span className="text-muted-foreground">Залишилось</span>
                <span className="font-semibold tabular-nums">
                  {roundedRemainingSeconds === null
                    ? "—"
                    : formatMappingCountdown(roundedRemainingSeconds)}
                </span>
              </div>
            ) : null}
          </div>
          {context && !isExpired ? (
            <p className="text-xs text-muted-foreground">
              {context.sheetName ? `Аркуш: ${context.sheetName} · ` : ""}
              Доступно до {formatMappingDeadline(context.mappingExpiresAt)}
            </p>
          ) : null}
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-5 py-4 sm:px-6">
          {mappingQuery.isPending && !isExpired ? (
            <div className="flex min-h-48 items-center justify-center gap-3 text-sm text-muted-foreground">
              <LoaderCircleIcon className="size-5 animate-spin" />
              Завантажуємо зіставлення та приклади...
            </div>
          ) : null}

          {mappingQuery.isError && !selectedMappingErrorIsTerminal ? (
            <AuthInlineMessage
              variant="error"
              title="Не вдалося отримати зіставлення"
            >
              <div className="space-y-3">
                <p>{queryErrorMessage}</p>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void reconcileMappingContext()}
                  disabled={mappingQuery.isFetching}
                >
                  {mappingQuery.isFetching ? (
                    <LoaderCircleIcon className="animate-spin" />
                  ) : (
                    <RefreshCwIcon />
                  )}
                  Спробувати ще раз
                </Button>
              </div>
            </AuthInlineMessage>
          ) : null}

          {isExpired ? (
            <AuthInlineMessage
              variant="warning"
              title="Час на зіставлення колонок минув"
            >
              Завантажте файл ще раз, щоб розпочати новий імпорт.
            </AuthInlineMessage>
          ) : null}

          {context && !isExpired ? (
            <>
              {contextReviewRequired ? (
                <AuthInlineMessage
                  variant="warning"
                  title="Зіставлення на сервері оновилося"
                >
                  <div className="space-y-3">
                    <p>
                      Перевірте актуальні призначення та приклади. Попередній
                      локальний draft більше не можна підтвердити.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => {
                        if (currentContextVersion) {
                          setReviewedContextVersion(currentContextVersion);
                        }
                        setLocalMessage(null);
                      }}
                    >
                      Переглянув(-ла) актуальне зіставлення
                    </Button>
                  </div>
                </AuthInlineMessage>
              ) : null}

              {policyMismatch ? (
                <AuthInlineMessage
                  variant="error"
                  title="Несумісна політика зіставлення"
                >
                  Backend повернув набір mapping targets, який відрізняється від
                  погоджених {REGISTRY_IMPORT_MAPPING_TARGETS.length} обов’язкових полів. Підтвердження вимкнено;
                  оновіть список або зверніться до адміністратора.
                </AuthInlineMessage>
              ) : null}

              {localMessage && !contextReviewRequired ? (
                <AuthInlineMessage variant="info" title="Інформація">
                  {localMessage}
                </AuthInlineMessage>
              ) : null}

              {confirmMutation.error &&
              getErrorStatus(confirmMutation.error) !== 410 ? (
                <AuthInlineMessage
                  variant="error"
                  title={
                    getErrorStatus(confirmMutation.error) === 400
                      ? "Перевірте призначення колонок"
                      : "Не вдалося підтвердити зіставлення"
                  }
                >
                  {getErrorMessage(
                    confirmMutation.error,
                    "Сервер не підтвердив mapping.",
                  )}
                </AuthInlineMessage>
              ) : null}

              {context.remainingSeconds <= 0 || isDeadlineReached ? (
                <AuthInlineMessage variant="warning" title="Перевіряємо строк">
                  Підтвердження заблоковано, доки сервер не підтвердить
                  актуальний стан імпорту.
                </AuthInlineMessage>
              ) : null}

              {validation && !validation.valid && !policyMismatch ? (
                <AuthInlineMessage
                  variant="warning"
                  title="Завершіть зіставлення"
                  icon={AlertCircleIcon}
                >
                  {validation.missingRequired.length > 0
                    ? `Потрібно зіставити обов’язкові поля: ${validation.missingRequired
                        .map(
                          (field) =>
                            context.fields.find(
                              (itemField) => itemField.field === field,
                            )?.label ?? field,
                        )
                        .join(", ")}.`
                    : validation.duplicateSourceIndexes.length > 0
                      ? "Одна колонка файлу не може бути призначена кільком полям."
                      : "Перевірте, що кожне призначення вказує на наявну колонку файлу."}
                </AuthInlineMessage>
              ) : null}

              <div className="flex min-h-0 flex-1 flex-col overflow-hidden rounded-xl border border-border/70">
                <div className="min-h-0 flex-1 overflow-auto overscroll-none">
                  <Table
                    className="min-w-[58rem]"
                    containerClassName="overflow-visible"
                  >
                    <TableHeader>
                      <TableRow className="hover:bg-muted">
                        <TableHead className="sticky top-0 z-20 w-[22%] bg-muted px-4 py-3">
                          Дані додатка
                        </TableHead>
                        <TableHead className="sticky top-0 z-20 w-[30%] bg-muted px-4 py-3">
                          Колонка файлу
                        </TableHead>
                        <TableHead className="sticky top-0 z-20 bg-muted px-4 py-3">
                          Приклади з файлу
                        </TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {visibleFields.map((field) => {
                        const sourceColumnIndex = draft[field.field] ?? null;
                        const needsReview = context.reviewRequiredFields.includes(
                          field.field,
                        );
                        const isUnresolved = context.unresolvedRequiredFields.includes(
                          field.field,
                        );
                        const sourceColumn =
                          sourceColumnIndex === null
                            ? undefined
                            : context.columns.find(
                                (column) =>
                                  column.sourceColumnIndex ===
                                  sourceColumnIndex,
                              );
                        const exactAssignment = context.assignments.find(
                          (assignment) =>
                            assignment.field === field.field &&
                            assignment.matchType === "canonical",
                        );
                        const hasExactMatch =
                          exactAssignment?.sourceColumnIndex ===
                          sourceColumnIndex;
                        const feedback = sourceColumn
                          ? context.compatibilityFeedback.entries.find(
                              (entry) =>
                                entry.expectedType === field.expectedType &&
                                entry.sourceColumnIndex === sourceColumnIndex,
                            )
                          : undefined;
                        const controlDisabled = Boolean(
                          confirmMutation.isPending ||
                          isConfirmationInFlight ||
                          isRefreshing ||
                          isDeadlineReached ||
                          contextReviewRequired ||
                          mappingQuery.isError ||
                          policyMismatch,
                        );

                        return (
                          <TableRow key={field.field}>
                            <TableCell className="whitespace-normal px-4 py-3 align-top">
                              <div className="space-y-1.5">
                                <p className="font-medium text-foreground">
                                  {field.label}
                                </p>
                                <span
                                  className="inline-flex rounded-full border border-primary/20 bg-primary/10 px-2 py-0.5 text-[11px] font-medium text-primary"
                                >
                                  Обов’язкове
                                </span>
                                {needsReview &&
                                (!isUnresolved ||
                                  sourceColumnIndex === null) ? (
                                  <p className="text-xs text-amber-700 dark:text-amber-300">
                                    {isUnresolved && sourceColumnIndex === null
                                      ? "Автоматично не зіставлено. Оберіть колонку для цього поля."
                                      : "Перевірте автоматичне зіставлення цього поля."}
                                  </p>
                                ) : null}
                              </div>
                            </TableCell>
                            <TableCell className="whitespace-normal px-4 py-3 align-top">
                              <Select
                                value={
                                  sourceColumnIndex === null
                                    ? "__unassigned"
                                    : String(sourceColumnIndex)
                                }
                                onValueChange={(value) =>
                                  handleDraftChange(field.field, value)
                                }
                                disabled={controlDisabled}
                              >
                                <SelectTrigger
                                  className="w-full"
                                  aria-label={`Колонка файлу для ${field.label} (обов’язкове поле)`}
                                >
                                  <SelectValue className="min-w-0 truncate">
                                    {sourceColumn
                                      ? formatSourceColumnOption(sourceColumn)
                                      : "Оберіть колонку"}
                                  </SelectValue>
                                </SelectTrigger>
                                <SelectContent
                                  alignItemWithTrigger={false}
                                  className="max-h-72 p-1"
                                >
                                  <SelectItem value="__unassigned">
                                    Не зіставлено
                                  </SelectItem>
                                  {context.columns.map((column) => {
                                    const assignedToAnotherField =
                                      REGISTRY_IMPORT_MAPPING_TARGETS.some(
                                        (otherField) =>
                                          otherField !== field.field &&
                                          draft[otherField] ===
                                            column.sourceColumnIndex,
                                      );

                                    return (
                                      <SelectItem
                                        key={`${column.sourceColumnIndex}-${column.label}`}
                                        value={String(column.sourceColumnIndex)}
                                        disabled={
                                          controlDisabled ||
                                          (assignedToAnotherField &&
                                            sourceColumnIndex !==
                                              column.sourceColumnIndex)
                                        }
                                      >
                                        {formatSourceColumnOption(column)}
                                      </SelectItem>
                                    );
                                  })}
                                </SelectContent>
                              </Select>
                              {hasExactMatch ? (
                                <span className="mt-1.5 inline-flex rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                                  Точний збіг
                                </span>
                              ) : null}
                              {field.required && sourceColumnIndex === null ? (
                                <p className="mt-1 text-xs text-muted-foreground">
                                  Потрібно призначити одну колонку.
                                </p>
                              ) : null}
                            </TableCell>
                            <TableCell className="whitespace-normal px-4 py-3 align-top">
                              {sourceColumn ? (
                                <div className="space-y-2">
                                  {sourceColumn.sampleValues.length > 0 ? (
                                    <ul className="space-y-1">
                                      {sourceColumn.sampleValues.map(
                                        (sample, index) => (
                                          <li
                                            key={`${sourceColumn.sourceColumnIndex}-${index}`}
                                            className="break-words rounded-md bg-muted/40 px-2 py-1 text-xs text-foreground"
                                          >
                                            {sample || (
                                              <span className="text-muted-foreground">
                                                (порожнє значення)
                                              </span>
                                            )}
                                          </li>
                                        ),
                                      )}
                                    </ul>
                                  ) : (
                                    <p className="text-xs text-muted-foreground">
                                      Прикладів немає.
                                    </p>
                                  )}
                                  {feedback?.assessment === "warning" ? (
                                    <AuthInlineMessage
                                      variant="warning"
                                      title="Можлива несумісність типу"
                                      className="px-2 py-1.5 text-xs"
                                    >
                                      {feedback.warnings.map((warning) => (
                                        <p
                                          key={`${warning.sampleIndex}-${warning.code}`}
                                        >
                                          {warning.message}
                                        </p>
                                      ))}
                                    </AuthInlineMessage>
                                  ) : feedback?.assessment ===
                                    "insufficient_sample" ? (
                                    <p className="text-xs text-muted-foreground">
                                      Недостатньо прикладів для оцінки типу.
                                    </p>
                                  ) : feedback?.assessment ===
                                    "no_warning" ? null : (
                                    <p className="text-xs text-muted-foreground">
                                      Немає оцінки прикладів.
                                    </p>
                                  )}
                                </div>
                              ) : (
                                <p className="text-xs text-muted-foreground">
                                  Виберіть колонку, щоб переглянути приклади.
                                </p>
                              )}
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>
              </div>

              <p className="text-xs text-muted-foreground">
                Попередження оцінюють лише доступні приклади та не блокують
                підтвердження. Відповідальність за вибір зіставлення залишається
                за користувачем.
              </p>
            </>
          ) : null}
        </div>

        <DialogFooter className="mx-0 mb-0 gap-2 px-5 py-4 sm:px-6">
          <div className="mr-auto flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
            {isRefreshing ? (
              <LoaderCircleIcon className="size-4 animate-spin" />
            ) : context && validation?.valid ? (
              <CheckCircle2Icon className="size-4 text-emerald-600" />
            ) : (
              <AlertCircleIcon className="size-4" />
            )}
            <span>
              {isRefreshing
                ? "Перевіряємо актуальність"
                : contextReviewRequired
                  ? "Перегляньте оновлене зіставлення"
                  : validation?.valid
                    ? "Усі обов’язкові поля зіставлено"
                    : "Потрібно зіставити обов’язкові поля"}
            </span>
          </div>
          <Button variant="outline" onClick={handleClose}>
            Закрити
          </Button>
          <Button onClick={() => void handleConfirm()} disabled={!canConfirm}>
            {isConfirmationInFlight || confirmMutation.isPending ? (
              <LoaderCircleIcon className="animate-spin" />
            ) : null}
            {isConfirmationInFlight || confirmMutation.isPending
              ? "Підтверджуємо..."
              : "Підтвердити імпорт"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
