import { requestJson } from "@/lib/api/http-client";
import type {
  AccessTermInput,
  AccessTermUnit,
  AdminUserAccess,
  AllowedEmail,
  Paginated,
  RegistrationPolicy,
  RegistrationMode,
  AdminUser,
} from "@/lib/admin/admin-model";

export function getRegistrationPolicyRequest(accessToken: string) {
  return requestJson<RegistrationPolicy>({
    path: "/api/admin/registration-policy",
    accessToken,
  });
}

export function updateRegistrationPolicyRequest({
  accessToken,
  mode,
}: {
  accessToken: string;
  mode: RegistrationMode;
}) {
  return requestJson<RegistrationPolicy>({
    path: "/api/admin/registration-policy",
    method: "PATCH",
    accessToken,
    body: { mode },
  });
}

export function getAllowedEmailsRequest({
  accessToken,
  page,
  limit,
}: {
  accessToken: string;
  page: number;
  limit: number;
}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  return requestJson<Paginated<AllowedEmail>>({
    path: `/api/admin/allowed-emails?${params.toString()}`,
    accessToken,
  });
}

export function addAllowedEmailRequest({
  accessToken,
  email,
  accessTerm,
}: {
  accessToken: string;
  email: string;
  accessTerm?: AccessTermInput;
}) {
  return requestJson<AllowedEmail>({
    path: "/api/admin/allowed-emails",
    method: "POST",
    accessToken,
    body: accessTerm ? { email, accessTerm } : { email },
  });
}

export function updateAllowedEmailAccessTermRequest({
  accessToken,
  emailId,
  accessTerm,
}: {
  accessToken: string;
  emailId: string;
  accessTerm: AccessTermInput;
}) {
  return requestJson<AllowedEmail>({
    path: `/api/admin/allowed-emails/${encodeURIComponent(emailId)}/access-term`,
    method: "PATCH",
    accessToken,
    body: accessTerm,
  });
}

export function deleteAllowedEmailRequest({
  accessToken,
  emailId,
}: {
  accessToken: string;
  emailId: string;
}) {
  return requestJson<{ message: string }>({
    path: `/api/admin/allowed-emails/${encodeURIComponent(emailId)}`,
    method: "DELETE",
    accessToken,
  });
}

export function getAdminUsersRequest({
  accessToken,
  page,
  limit,
  search,
}: {
  accessToken: string;
  page: number;
  limit: number;
  search: string;
}) {
  const params = new URLSearchParams({
    page: String(page),
    limit: String(limit),
  });
  if (search.trim()) params.set("search", search.trim());
  return requestJson<Paginated<AdminUser>>({
    path: `/api/admin/users?${params.toString()}`,
    accessToken,
  });
}

export function updateAdminUserAccessRequest({
  accessToken,
  userId,
  unit,
  value,
}: {
  accessToken: string;
  userId: string;
  unit: AccessTermUnit;
  value?: number;
}) {
  const body = unit === "UNLIMITED" ? { unit } : { unit, value };
  return requestJson<AdminUserAccess>({
    path: `/api/admin/users/${encodeURIComponent(userId)}/access-term`,
    method: "PATCH",
    accessToken,
    body,
  });
}

export function setAdminUserBlockedRequest({
  accessToken,
  userId,
  blocked,
}: {
  accessToken: string;
  userId: string;
  blocked: boolean;
}) {
  return requestJson<AdminUserAccess>({
    path: `/api/admin/users/${encodeURIComponent(userId)}/${blocked ? "block" : "unblock"}`,
    method: "POST",
    accessToken,
  });
}
