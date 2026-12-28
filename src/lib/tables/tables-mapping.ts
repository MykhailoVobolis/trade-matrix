import type {
  ConfirmRegistryImportMappingPayload,
  RegistryImportMappingResponse,
  RegistryImportMappingTarget,
  RegistryImportStatus,
} from "@/lib/tables/tables-api";

export const REGISTRY_IMPORT_REQUIRED_MAPPING_FIELDS = [
  "sellerTaxNumber",
  "sellerName",
  "buyerRegionCode",
  "buyerTaxNumber",
  "buyerName",
  "invoiceDate",
  "itemDescription",
  "uktzedCode",
  "unitName",
  "quantity",
  "unitPriceActual",
  "supplyAmountWithoutVat",
  "vatAmount",
] as const satisfies readonly RegistryImportMappingTarget[];

export const REGISTRY_IMPORT_MAPPING_TARGETS = [
  ...REGISTRY_IMPORT_REQUIRED_MAPPING_FIELDS,
] as const satisfies readonly RegistryImportMappingTarget[];

export type RegistryImportRecommendedHeader = {
  header: string;
};

export const REGISTRY_IMPORT_RECOMMENDED_REQUIRED_HEADERS: readonly RegistryImportRecommendedHeader[] =
  [
    { header: "Податковий № (Продавець)" },
    { header: "Найменування/ПІБ (Продавець)" },
    { header: "Область (Покупець)" },
    { header: "Податковий № (Покупець)" },
    { header: "Найменування/ПІБ (Покупець)" },
    { header: "Дата виписки" },
    { header: "Номенклатура товарів/послуг" },
    { header: "Код УКТЗЕД" },
    { header: "Одиниця виміру товару/ послуги" },
    { header: "Кількість (об’єм, обсяг)" },
    { header: "Ціна постачання одиниці товару/послуги без ПДВ" },
    { header: "Обсяги постачання без ПДВ" },
    { header: "Сума ПДВ" },
  ];

export type RegistryImportMappingDraft = Partial<
  Record<RegistryImportMappingTarget, number | null>
>;

export type RegistryImportMappingValidation = {
  valid: boolean;
  policyMismatch: boolean;
  missingRequired: RegistryImportMappingTarget[];
  duplicateSourceIndexes: number[];
  invalidSourceIndexes: RegistryImportMappingTarget[];
};

const targetSet = new Set<string>(REGISTRY_IMPORT_MAPPING_TARGETS);
const requiredSet = new Set<string>(REGISTRY_IMPORT_REQUIRED_MAPPING_FIELDS);
const expectedMappingTypes = new Set(["text", "date", "decimal"]);

export function isRegistryImportMappingTarget(
  value: string,
): value is RegistryImportMappingTarget {
  return targetSet.has(value);
}

export function initializeRegistryImportMappingDraft(
  context: RegistryImportMappingResponse,
): RegistryImportMappingDraft {
  const draft: RegistryImportMappingDraft = {};

  context.fields.forEach(({ field }) => {
    if (!isRegistryImportMappingTarget(field)) {
      return;
    }

    draft[field] =
      context.assignments.find((assignment) => assignment.field === field)
        ?.sourceColumnIndex ?? null;
  });

  return draft;
}

export function getRegistryImportMappingPolicyMismatch(
  context: RegistryImportMappingResponse,
) {
  if (context.fields.length !== REGISTRY_IMPORT_MAPPING_TARGETS.length) {
    return true;
  }

  const columnIndexes = new Set(
    context.columns.map((column) => column.sourceColumnIndex),
  );

  if (
    context.columns.some(
      (column) =>
        !Number.isInteger(column.sourceColumnIndex) ||
        column.sourceColumnIndex < 0,
    ) ||
    columnIndexes.size !== context.columns.length
  ) {
    return true;
  }

  const seen = new Set<string>();

  for (const field of context.fields) {
    if (
      !isRegistryImportMappingTarget(field.field) ||
      seen.has(field.field) ||
      field.required !== requiredSet.has(field.field) ||
      !expectedMappingTypes.has(field.expectedType)
    ) {
      return true;
    }

    seen.add(field.field);
  }

  if (REGISTRY_IMPORT_MAPPING_TARGETS.some((field) => !seen.has(field))) {
    return true;
  }

  const assignedTargets = new Set<string>();
  const assignedColumns = new Set<number>();

  for (const assignment of context.assignments) {
    if (
      !isRegistryImportMappingTarget(assignment.field) ||
      assignedTargets.has(assignment.field) ||
      !Number.isInteger(assignment.sourceColumnIndex) ||
      !columnIndexes.has(assignment.sourceColumnIndex) ||
      assignedColumns.has(assignment.sourceColumnIndex)
    ) {
      return true;
    }

    assignedTargets.add(assignment.field);
    assignedColumns.add(assignment.sourceColumnIndex);
  }

  const reviewFields = [
    ...context.reviewRequiredFields,
    ...context.unresolvedRequiredFields,
    ...context.reviewOptionalFields,
    ...context.unresolvedOptionalFields,
  ];

  if (
    context.reviewOptionalFields.length > 0 ||
    context.unresolvedOptionalFields.length > 0 ||
    reviewFields.some((field) => !isRegistryImportMappingTarget(field)) ||
    context.optionalCandidateSourceColumnIndices.some(
      (index) => !Number.isInteger(index) || !columnIndexes.has(index),
    )
  ) {
    return true;
  }

  return false;
}

export function validateRegistryImportMappingDraft(
  context: RegistryImportMappingResponse,
  draft: RegistryImportMappingDraft,
): RegistryImportMappingValidation {
  const policyMismatch = getRegistryImportMappingPolicyMismatch(context);
  const columnIndexes = new Set(
    context.columns.map((column) => column.sourceColumnIndex),
  );
  const assignedIndexes: number[] = [];
  const invalidSourceIndexes: RegistryImportMappingTarget[] = [];
  const missingRequired: RegistryImportMappingTarget[] = [];

  for (const target of REGISTRY_IMPORT_MAPPING_TARGETS) {
    const sourceColumnIndex = draft[target];

    if (sourceColumnIndex === null || sourceColumnIndex === undefined) {
      if (requiredSet.has(target)) {
        missingRequired.push(target);
      }
      continue;
    }

    if (
      !Number.isInteger(sourceColumnIndex) ||
      sourceColumnIndex < 0 ||
      !columnIndexes.has(sourceColumnIndex)
    ) {
      invalidSourceIndexes.push(target);
      continue;
    }

    assignedIndexes.push(sourceColumnIndex);
  }

  const indexCounts = new Map<number, number>();
  assignedIndexes.forEach((index) => {
    indexCounts.set(index, (indexCounts.get(index) ?? 0) + 1);
  });
  const duplicateSourceIndexes = Array.from(indexCounts)
    .filter(([, count]) => count > 1)
    .map(([index]) => index);

  return {
    valid:
      !policyMismatch &&
      missingRequired.length === 0 &&
      invalidSourceIndexes.length === 0 &&
      duplicateSourceIndexes.length === 0,
    policyMismatch,
    missingRequired,
    duplicateSourceIndexes,
    invalidSourceIndexes,
  };
}

export function buildRegistryImportMappingPayload(
  context: RegistryImportMappingResponse,
  draft: RegistryImportMappingDraft,
): ConfirmRegistryImportMappingPayload | null {
  const validation = validateRegistryImportMappingDraft(context, draft);

  if (!validation.valid) {
    return null;
  }

  return {
    revision: context.revision,
    assignments: REGISTRY_IMPORT_MAPPING_TARGETS.flatMap((field) => {
      const sourceColumnIndex = draft[field];

      return sourceColumnIndex === null || sourceColumnIndex === undefined
        ? []
        : [{ field, sourceColumnIndex }];
    }),
  };
}

export function getRegistryImportMappingContextSignature(
  context: RegistryImportMappingResponse,
) {
  const sortBy = <T>(items: T[], getKey: (item: T) => string) =>
    [...items].sort((left, right) => getKey(left).localeCompare(getKey(right)));

  return JSON.stringify({
    importId: context.importId,
    fields: sortBy(context.fields, (field) => field.field),
    columns: sortBy(context.columns, (column) =>
      String(column.sourceColumnIndex).padStart(10, "0"),
    ),
    assignments: sortBy(
      context.assignments,
      (assignment) => `${assignment.field}:${assignment.sourceColumnIndex}`,
    ),
    reviewRequiredFields: [...context.reviewRequiredFields].sort(),
    unresolvedRequiredFields: [...context.unresolvedRequiredFields].sort(),
    reviewOptionalFields: [...context.reviewOptionalFields].sort(),
    unresolvedOptionalFields: [...context.unresolvedOptionalFields].sort(),
    optionalCandidateSourceColumnIndices: [
      ...context.optionalCandidateSourceColumnIndices,
    ].sort((left, right) => left - right),
    compatibilityFeedback: {
      ...context.compatibilityFeedback,
      entries: sortBy(
        context.compatibilityFeedback.entries,
        (entry) => `${entry.expectedType}:${entry.sourceColumnIndex}`,
      ).map((entry) => ({
        ...entry,
        warnings: sortBy(entry.warnings, (warning) =>
          String(warning.sampleIndex).padStart(10, "0"),
        ),
      })),
    },
  });
}

export function formatMappingDeadline(value: string) {
  const date = new Date(value);

  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("uk-UA", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export function formatMappingCountdown(totalSeconds: number) {
  const safeSeconds = Math.max(0, Math.ceil(totalSeconds));
  const hours = Math.floor(safeSeconds / 3600);
  const minutes = Math.floor((safeSeconds % 3600) / 60);
  const seconds = safeSeconds % 60;

  return hours > 0
    ? `${hours}:${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`
    : `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
}

export function getRegistryMappingStatusAction(item?: {
  status: RegistryImportStatus;
  failureCode?: string | null;
}) {
  if (!item || item.status === "awaiting_mapping") return "keep";
  return item.status === "failed" && item.failureCode === "MAPPING_EXPIRED"
    ? "recheck"
    : "close";
}
