import { requestJson } from "@/lib/api/http-client";

export const MAX_TABLE_UPLOAD_FILES = 10;
export const MAX_TABLE_UPLOAD_FILE_SIZE_BYTES = 20 * 1024 * 1024;
export const MAX_TABLE_UPLOAD_TOTAL_SIZE_BYTES = 50 * 1024 * 1024;
export const TABLE_UPLOAD_ACCEPTED_EXTENSIONS = [".xlsx", ".csv"] as const;
export const TABLE_UPLOAD_ACCEPT_ATTRIBUTE = [
  ".xlsx",
  ".csv",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "text/csv",
].join(",");

export type RegistryImportStatus =
  "queued" | "processing" | "awaiting_mapping" | "completed" | "failed";
export type RegistryImportFileType = "XLSX" | "CSV";

export type RegistryImportMappingTarget =
  | "sellerTaxNumber"
  | "sellerName"
  | "buyerRegionCode"
  | "buyerTaxNumber"
  | "buyerName"
  | "registrationNumber"
  | "invoiceNumber"
  | "invoiceDate"
  | "itemDescription"
  | "uktzedCode"
  | "unitName"
  | "quantity"
  | "unitPriceActual"
  | "supplyAmountWithoutVat"
  | "vatAmount";

export type RegistryImportMappingField = {
  field: RegistryImportMappingTarget;
  label: string;
  /** Requires a source-column assignment; source cell values may still be blank. */
  required: boolean;
  expectedType: "text" | "date" | "decimal";
};

export type RegistryImportSourceColumn = {
  sourceColumnIndex: number;
  label: string;
  header: string;
  sampleValues: string[];
  sampleCellKinds: Array<"blank" | "date" | "number" | "text">;
};

export type RegistryImportMappingAssignment = {
  field: RegistryImportMappingTarget;
  sourceColumnIndex: number;
  matchType: "canonical" | "synonym" | "manual";
};

export type RegistryImportCompatibilityWarning = {
  sampleIndex: number;
  code: "POTENTIAL_TYPE_MISMATCH";
  severity: "warning";
  message: string;
};

export type RegistryImportCompatibilityFeedbackEntry = {
  expectedType: "text" | "date" | "decimal";
  sourceColumnIndex: number;
  assessment: "insufficient_sample" | "no_warning" | "warning";
  warnings: RegistryImportCompatibilityWarning[];
};

export type RegistryImportCompatibilityFeedback = {
  scope: "preview";
  sampledRowCount: number;
  entries: RegistryImportCompatibilityFeedbackEntry[];
};

export type RegistryImportMappingResponse = {
  importId: string;
  revision: number;
  dictionaryVersion: string;
  sheetName: string | null;
  fields: RegistryImportMappingField[];
  columns: RegistryImportSourceColumn[];
  assignments: RegistryImportMappingAssignment[];
  reviewRequiredFields: RegistryImportMappingTarget[];
  unresolvedRequiredFields: RegistryImportMappingTarget[];
  reviewOptionalFields: RegistryImportMappingTarget[];
  unresolvedOptionalFields: RegistryImportMappingTarget[];
  /** Legacy API name for source columns whose headers were not recognized. */
  optionalCandidateSourceColumnIndices: number[];
  compatibilityFeedback: RegistryImportCompatibilityFeedback;
  mappingExpiresAt: string;
  serverTime: string;
  remainingSeconds: number;
};

export type ConfirmRegistryImportMappingPayload = {
  revision: number;
  assignments: Array<{
    field: RegistryImportMappingTarget;
    sourceColumnIndex: number;
  }>;
};

export type RegistryImportUploadItem = {
  id: string;
  fileName: string;
  fileType: RegistryImportFileType;
  fileSizeBytes?: number | null;
  fileSizeMb?: number | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  finishedAt: string | null;
};

export type RegistryImportItem = RegistryImportUploadItem & {
  status: RegistryImportStatus;
  rowCount: number | null;
  savedRowCount: number | null;
  duplicateRowCount: number | null;
  mappingRevision: number;
  requiresMapping: boolean;
  reviewRequiredFields?: RegistryImportMappingTarget[];
  unresolvedRequiredFields?: RegistryImportMappingTarget[];
  reviewOptionalFields?: RegistryImportMappingTarget[];
  unresolvedOptionalFields?: RegistryImportMappingTarget[];
  /** Legacy API name for source columns whose headers were not recognized. */
  optionalCandidateSourceColumnIndices?: number[];
  mappingExpiresAt?: string | null;
  mappingRemainingSeconds?: number | null;
  failureCode?: string | null;
};

export type RegistryImportListResponse = {
  items: RegistryImportItem[];
  total: number;
  page: number;
  perPage: number;
};

export type RegistryImportUploadResponse = {
  items: RegistryImportItem[];
};

export type RegistryImportStats = {
  completedCount: number;
  processingCount: number;
  queuedCount: number;
  awaitingMappingCount: number;
  failedCount: number;
  totalFiles: number;
  totalSizeBytes: number;
  totalSizeMb: number;
};

export type RegistryImportRecordsQuery = {
  sellerRegionCode?: string;
  sellerDistrictCode?: string;
  sellerIpn?: string;
  sellerName?: string;
  buyerRegionCode?: string;
  buyerDistrictCode?: string;
  buyerIpn?: string;
  buyerName?: string;
  invoiceDateFrom?: string;
  invoiceDateTo?: string;
  itemDescription?: string;
  uktzedCode?: string;
  unitName?: string;
  page?: number;
  perPage?: number;
  sortBy?: string;
  sortOrder?: "asc" | "desc";
};

export type RegistryImportRecord = {
  id: string;
  importId: string;
  rowNumber: number;
  sellerRegionCode: string | null;
  sellerDistrictCode: string | null;
  sellerIpn: string | null;
  sellerName: string | null;
  buyerRegionCode: string | null;
  buyerDistrictCode: string | null;
  buyerIpn: string | null;
  buyerName: string | null;
  invoiceDate: string | null;
  itemDescription: string | null;
  uktzedCode: string | null;
  unitName: string | null;
  unitPriceActual: string | null;
  createdAt: string;
};

export type RegistryImportRecordsResponse = {
  items: RegistryImportRecord[];
  total: number;
  page: number;
  perPage: number;
};

type RegistryImportListQuery = {
  page?: number;
  perPage?: number;
  search?: string;
  status?: RegistryImportStatus;
};

type MessageResponse = {
  message: string;
};

export type PreparedTablesUploadPayload = {
  files: File[];
  formData: FormData;
  fileCount: number;
  totalBytes: number;
};

export type TablesUploadValidationError =
  | "too-many-files"
  | "total-size-too-large"
  | "file-too-large"
  | "unsupported-extension";

export type TablesUploadFileRejection = {
  file: File;
  reason: "file-too-large" | "unsupported-extension";
};

export type TablesUploadAssessment =
  | {
      valid: false;
      requestError: "too-many-files" | "total-size-too-large";
    }
  | {
      valid: true;
      acceptedFiles: File[];
      rejectedFiles: TablesUploadFileRejection[];
    };

export function assessTablesUploadFiles(files: File[]): TablesUploadAssessment {
  if (files.length > MAX_TABLE_UPLOAD_FILES) {
    return { valid: false, requestError: "too-many-files" };
  }

  if (
    files.reduce((totalBytes, file) => totalBytes + file.size, 0) >
    MAX_TABLE_UPLOAD_TOTAL_SIZE_BYTES
  ) {
    return { valid: false, requestError: "total-size-too-large" };
  }

  const acceptedFiles: File[] = [];
  const rejectedFiles: TablesUploadFileRejection[] = [];

  files.forEach((file) => {
    const normalizedName = file.name.toLowerCase();
    const hasAcceptedExtension = TABLE_UPLOAD_ACCEPTED_EXTENSIONS.some(
      (extension) => normalizedName.endsWith(extension),
    );

    if (!hasAcceptedExtension) {
      rejectedFiles.push({ file, reason: "unsupported-extension" });
    } else if (file.size > MAX_TABLE_UPLOAD_FILE_SIZE_BYTES) {
      rejectedFiles.push({ file, reason: "file-too-large" });
    } else {
      acceptedFiles.push(file);
    }
  });

  return { valid: true, acceptedFiles, rejectedFiles };
}

function buildQueryString(params: Record<string, string | number | undefined>) {
  const searchParams = new URLSearchParams();

  Object.entries(params).forEach(([key, value]) => {
    if (value === undefined) {
      return;
    }

    const normalizedValue = typeof value === "string" ? value.trim() : value;

    if (normalizedValue === "") {
      return;
    }

    searchParams.set(key, String(normalizedValue));
  });

  const queryString = searchParams.toString();

  return queryString ? `?${queryString}` : "";
}

export function prepareTablesUploadPayload(
  files: File[],
): PreparedTablesUploadPayload {
  const formData = new FormData();

  files.forEach((file) => {
    formData.append("files", file);
  });

  return {
    files,
    formData,
    fileCount: files.length,
    totalBytes: files.reduce((sum, file) => sum + file.size, 0),
  };
}

export async function uploadRegistryImportsRequest({
  formData,
  accessToken,
}: {
  formData: FormData;
  accessToken: string;
}): Promise<RegistryImportUploadResponse> {
  return requestJson<RegistryImportUploadResponse>({
    path: "/api/registry-imports/upload",
    method: "POST",
    body: formData,
    accessToken,
  });
}

export async function getRegistryImportsRequest({
  page,
  perPage,
  search,
  status,
  accessToken,
}: RegistryImportListQuery & {
  accessToken: string;
}): Promise<RegistryImportListResponse> {
  const queryString = buildQueryString({
    page,
    perPage,
    search,
    status,
  });

  return requestJson<RegistryImportListResponse>({
    path: `/api/registry-imports${queryString}`,
    accessToken,
  });
}

export async function getRegistryImportStatsRequest({
  accessToken,
}: {
  accessToken: string;
}): Promise<RegistryImportStats> {
  return requestJson<RegistryImportStats>({
    path: "/api/registry-imports/stats",
    accessToken,
  });
}

export async function getRegistryImportMappingRequest({
  id,
  accessToken,
}: {
  id: string;
  accessToken: string;
}): Promise<RegistryImportMappingResponse> {
  return requestJson<RegistryImportMappingResponse>({
    path: `/api/registry-imports/${id}/mapping`,
    accessToken,
  });
}

export async function confirmRegistryImportMappingRequest({
  id,
  payload,
  accessToken,
}: {
  id: string;
  payload: ConfirmRegistryImportMappingPayload;
  accessToken: string;
}): Promise<RegistryImportItem> {
  return requestJson<RegistryImportItem>({
    path: `/api/registry-imports/${id}/mapping`,
    method: "POST",
    body: payload,
    accessToken,
  });
}

export async function deleteRegistryImportRequest({
  id,
  accessToken,
}: {
  id: string;
  accessToken: string;
}): Promise<MessageResponse> {
  return requestJson<MessageResponse>({
    path: `/api/registry-imports/${id}`,
    method: "DELETE",
    accessToken,
  });
}

export async function getRegistryImportRecordsRequest({
  accessToken,
  ...query
}: RegistryImportRecordsQuery & {
  accessToken: string;
}): Promise<RegistryImportRecordsResponse> {
  const queryString = buildQueryString(query);

  return requestJson<RegistryImportRecordsResponse>({
    path: `/api/registry-imports/records${queryString}`,
    accessToken,
  });
}
