"use client";

import { useEffect, useRef, useState } from "react";
import {
  useIsMutating,
  useMutation,
  useQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { format } from "date-fns";
import {
  ChevronLeftIcon,
  ChevronRightIcon,
  LaptopIcon,
  LoaderCircleIcon,
  MoreHorizontalIcon,
  SearchIcon,
  Trash2Icon,
} from "lucide-react";
import { useRouter } from "next/navigation";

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
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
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
import {
  addAllowedEmailRequest,
  deleteAllowedEmailRequest,
  getAdminUsersRequest,
  getAllowedEmailsRequest,
  getRegistrationPolicyRequest,
  setAdminUserBlockedRequest,
  updateAdminUserAccessRequest,
  updateRegistrationPolicyRequest,
} from "@/lib/admin/admin-api";
import type {
  AllowedEmail,
  AccessTermUnit,
  AdminUser,
  AdminUserSession,
  Paginated,
  RegistrationMode,
} from "@/lib/admin/admin-model";
import {
  accessTermValueSchema,
  allowedEmailSchema,
} from "@/lib/admin/admin-schemas";
import { useAuthSessionStore } from "@/lib/auth/auth-session-store";
import { ApiError } from "@/lib/api/http-client";

const pageSizes = [5, 10, 20, 50, 100];

function shouldRetryAdminQuery(failureCount: number, error: unknown) {
  if (
    error instanceof ApiError &&
    [400, 401, 403, 404].includes(error.status)
  ) {
    return false;
  }
  return failureCount < 2;
}

function formatDate(value: string | null) {
  if (!value) return "Unlimited";
  const date = new Date(value);
  return Number.isNaN(date.getTime())
    ? value
    : format(date, "MMM d, yyyy, h:mm a");
}

function DateTimeDisplay({ value }: { value: string | null }) {
  if (!value) return <span>Unlimited</span>;

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return <span>{value}</span>;

  return (
    <span className="flex flex-col leading-tight">
      <span>{format(date, "MMM d, yyyy")}</span>
      <span className="text-xs text-muted-foreground">
        {format(date, "h:mm a")}
      </span>
    </span>
  );
}

function UserAccessBadge({ blocked }: { blocked: boolean }) {
  return (
    <span
      className={
        blocked
          ? "inline-flex rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive"
          : "inline-flex rounded-full bg-sidebar-primary/10 px-2 py-0.5 text-xs font-medium text-sidebar-primary"
      }
    >
      {blocked ? "Blocked" : "Active"}
    </span>
  );
}

function getErrorMessage(error: unknown) {
  return error instanceof Error
    ? error.message
    : "Request failed. Please try again.";
}

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  return (
    <section className="space-y-5 rounded-[1.75rem] border border-border/70 bg-card p-6 md:p-8">
      <div className="space-y-1">
        <h3 className="text-xl font-semibold tracking-tight">{title}</h3>
        <p className="text-sm text-muted-foreground">{description}</p>
      </div>
      {children}
    </section>
  );
}

function Pagination({
  page,
  limit,
  total,
  pageCount: pageCountOverride,
  rangeStart: rangeStartOverride,
  rangeEnd: rangeEndOverride,
  onPageChange,
  onLimitChange,
}: {
  page: number;
  limit: number;
  total: number;
  pageCount?: number;
  rangeStart?: number;
  rangeEnd?: number;
  onPageChange: (page: number) => void;
  onLimitChange: (limit: number) => void;
}) {
  const pageCount = pageCountOverride ?? Math.max(1, Math.ceil(total / limit));
  const rangeStart =
    rangeStartOverride ??
    (total === 0 ? 0 : Math.min((page - 1) * limit + 1, total));
  const rangeEnd = rangeEndOverride ?? Math.min(page * limit, total);
  const numberFormat = new Intl.NumberFormat("en-US");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-muted-foreground">
      <span>
        Showing {numberFormat.format(rangeStart)}–
        {numberFormat.format(rangeEnd)} of {numberFormat.format(total)} rows
      </span>
      <div className="flex items-center gap-3">
        <Select
          value={String(limit)}
          onValueChange={(value) => onLimitChange(Number(value))}
        >
          <SelectTrigger
            aria-label="Rows per page"
            className="h-8 min-w-28 rounded-lg px-3"
          >
            <SelectValue>{limit} / page</SelectValue>
          </SelectTrigger>
          <SelectContent
            side="bottom"
            sideOffset={4}
            align="end"
            alignItemWithTrigger={false}
            className="min-w-32 p-1"
          >
            {pageSizes.map((size) => (
              <SelectItem key={size} value={String(size)}>
                {size} / page
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <span>
          Page {page} of {pageCount}
        </span>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Previous page"
          disabled={page <= 1}
          onClick={() => onPageChange(page - 1)}
        >
          <ChevronLeftIcon />
        </Button>
        <Button
          variant="outline"
          size="icon-sm"
          aria-label="Next page"
          disabled={page >= pageCount}
          onClick={() => onPageChange(page + 1)}
        >
          <ChevronRightIcon />
        </Button>
      </div>
    </div>
  );
}

export function AdminSettingsPanel() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const accessToken = useAuthSessionStore((state) => state.accessToken);
  const currentUser = useAuthSessionStore((state) => state.currentUser);
  const isAuthReady = useAuthSessionStore((state) => state.isAuthReady);
  const accessRestriction = useAuthSessionStore(
    (state) => state.accessRestriction,
  );
  const setAdminAccessDenied = useAuthSessionStore(
    (state) => state.setAdminAccessDenied,
  );
  const isAdminAccessDenied = useAuthSessionStore(
    (state) => state.isAdminAccessDenied,
  );
  const [modeDraft, setModeDraft] = useState<RegistrationMode | null>(null);
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [emailToDelete, setEmailToDelete] = useState<AllowedEmail | null>(null);
  const [emailPage, setEmailPage] = useState(1);
  const [emailLimit, setEmailLimit] = useState(5);
  const [usersPage, setUsersPage] = useState(1);
  const [usersLimit, setUsersLimit] = useState(5);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [usersNotice, setUsersNotice] = useState("");
  const [selectedUser, setSelectedUser] = useState<AdminUser | null>(null);
  const [dialogAction, setDialogAction] = useState<
    "sessions" | "term" | "block" | "unblock" | null
  >(null);
  const [termUnit, setTermUnit] = useState<AccessTermUnit>("DAYS");
  const [termValue, setTermValue] = useState("14");
  const [termError, setTermError] = useState("");
  const [isUserMutationLocked, setIsUserMutationLocked] = useState(false);
  const userMutationPendingRef = useRef(false);
  const isAdmin = currentUser?.role === "ADMIN" && !isAdminAccessDenied;
  const queryEnabled = Boolean(
    accessToken && isAuthReady && isAdmin && !accessRestriction,
  );
  const userAccessMutationKey = [
    "admin",
    currentUser?.id,
    "user-access-mutation",
  ] as const;
  const activeUserAccessMutations = useIsMutating({
    mutationKey: userAccessMutationKey,
    exact: true,
  });

  function handleAdminRequired(error: unknown) {
    if (!(error instanceof ApiError) || error.code !== "ADMIN_REQUIRED") {
      return false;
    }
    queryClient.removeQueries({ queryKey: ["admin", currentUser?.id] });
    setAdminAccessDenied(
      "Administrator access is required. Your account permissions may have changed.",
    );
    router.replace("/app/settings/general");
    return true;
  }

  useEffect(() => {
    if (isAuthReady && !isAdmin) {
      router.replace("/app/settings/general");
    }
  }, [currentUser, isAdmin, isAuthReady, router]);

  useEffect(() => {
    const timeout = window.setTimeout(() => {
      const nextSearch = searchInput.trim().slice(0, 100);
      if (search !== nextSearch) {
        setUsersPage(1);
        setSearch(nextSearch);
      }
    }, 300);
    return () => window.clearTimeout(timeout);
  }, [search, searchInput]);

  useEffect(() => {
    if (accessRestriction || !isAdmin) {
      queryClient.removeQueries({ queryKey: ["admin", currentUser?.id] });
    }
  }, [accessRestriction, currentUser?.id, isAdmin, queryClient]);

  const policyQuery = useQuery({
    queryKey: ["admin", currentUser?.id, "registration-policy"],
    queryFn: () => getRegistrationPolicyRequest(accessToken!),
    enabled: queryEnabled,
    retry: shouldRetryAdminQuery,
  });
  const mode = modeDraft ?? policyQuery.data?.mode ?? "RESTRICTED";
  const emailsQuery = useQuery({
    queryKey: [
      "admin",
      currentUser?.id,
      "allowed-emails",
      emailPage,
      emailLimit,
    ],
    queryFn: () =>
      getAllowedEmailsRequest({
        accessToken: accessToken!,
        page: emailPage,
        limit: emailLimit,
      }),
    enabled: queryEnabled,
    retry: shouldRetryAdminQuery,
  });
  const usersQuery = useQuery({
    queryKey: [
      "admin",
      currentUser?.id,
      "users",
      usersPage,
      usersLimit,
      search,
    ],
    queryFn: () =>
      getAdminUsersRequest({
        accessToken: accessToken!,
        page: usersPage,
        limit: usersLimit,
        search,
      }),
    enabled: queryEnabled,
    retry: shouldRetryAdminQuery,
  });
  const cachedUsersPages = queryClient
    .getQueriesData<Paginated<AdminUser>>({
      queryKey: ["admin", currentUser?.id, "users"],
    })
    .filter(
      ([queryKey]) => queryKey[4] === usersLimit && queryKey[5] === search,
    );
  const knownUsersTotal =
    usersQuery.data?.total ??
    cachedUsersPages.find(([, data]) => data)?.[1]?.total ??
    0;
  const usersPageCount = Math.max(1, Math.ceil(knownUsersTotal / usersLimit));
  const allowedEmailItems = emailsQuery.data?.items ?? [];
  const protectedAdminEmail = isAdmin
    ? currentUser?.email.trim().toLowerCase()
    : undefined;
  const visibleAllowedEmailItems = allowedEmailItems.filter(
    (item) => item.email.trim().toLowerCase() !== protectedAdminEmail,
  );
  const hiddenAdminEmailOnCurrentPage =
    visibleAllowedEmailItems.length < allowedEmailItems.length;
  const cachedAllowedEmailPages = queryClient
    .getQueriesData<Paginated<AllowedEmail>>({
      queryKey: ["admin", currentUser?.id, "allowed-emails"],
    })
    .filter(([queryKey]) => queryKey[4] === emailLimit);
  const cachedEmailPageWithAdmin = cachedAllowedEmailPages.find(([, data]) =>
    data?.items.some(
      (item) => item.email.trim().toLowerCase() === protectedAdminEmail,
    ),
  );
  const protectedAdminEmailPageValue = cachedEmailPageWithAdmin?.[0][3];
  const protectedAdminEmailPage =
    typeof protectedAdminEmailPageValue === "number"
      ? protectedAdminEmailPageValue
      : undefined;
  const rawAllowedEmailTotal =
    emailsQuery.data?.total ??
    cachedAllowedEmailPages.find(([, data]) => data)?.[1]?.total ??
    0;
  const visibleAllowedEmailTotal = Math.max(
    0,
    rawAllowedEmailTotal -
      (protectedAdminEmailPage !== undefined || hiddenAdminEmailOnCurrentPage
        ? 1
        : 0),
  );
  const allowedEmailPageCount = Math.max(
    1,
    Math.ceil(rawAllowedEmailTotal / emailLimit),
  );
  const visibleEmailRangeStart = visibleAllowedEmailItems.length
    ? (emailPage - 1) * emailLimit -
      (typeof protectedAdminEmailPage === "number" &&
      protectedAdminEmailPage < emailPage
        ? 1
        : 0) +
      1
    : 0;
  const visibleEmailRangeEnd = visibleAllowedEmailItems.length
    ? visibleEmailRangeStart + visibleAllowedEmailItems.length - 1
    : 0;

  useEffect(() => {
    if (!emailsQuery.data || emailPage <= allowedEmailPageCount) return;

    const timeout = window.setTimeout(
      () => setEmailPage(allowedEmailPageCount),
      0,
    );
    return () => window.clearTimeout(timeout);
  }, [allowedEmailPageCount, emailPage, emailsQuery.data]);

  useEffect(() => {
    if (!usersQuery.data || usersPage <= usersPageCount) return;

    const timeout = window.setTimeout(() => setUsersPage(usersPageCount), 0);
    return () => window.clearTimeout(timeout);
  }, [usersPage, usersPageCount, usersQuery.data]);

  useEffect(() => {
    const queryError = [
      policyQuery.error,
      emailsQuery.error,
      usersQuery.error,
    ].find(
      (error) => error instanceof ApiError && error.code === "ADMIN_REQUIRED",
    );
    if (!queryError) return;
    queryClient.removeQueries({ queryKey: ["admin", currentUser?.id] });
    setAdminAccessDenied(
      "Administrator access is required. Your account permissions may have changed.",
    );
    router.replace("/app/settings/general");
  }, [
    currentUser?.id,
    emailsQuery.error,
    policyQuery.error,
    queryClient,
    router,
    setAdminAccessDenied,
    usersQuery.error,
  ]);

  const policyMutation = useMutation({
    mutationFn: (nextMode: RegistrationMode) =>
      updateRegistrationPolicyRequest({
        accessToken: accessToken!,
        mode: nextMode,
      }),
    onSuccess: async (policy) => {
      const queryKey = ["admin", currentUser?.id, "registration-policy"];
      await queryClient.cancelQueries({ queryKey });
      setModeDraft(null);
      queryClient.setQueryData(queryKey, policy);
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: handleAdminRequired,
  });
  const addEmailMutation = useMutation({
    mutationFn: (nextEmail: string) =>
      addAllowedEmailRequest({ accessToken: accessToken!, email: nextEmail }),
    onSuccess: () => {
      setEmail("");
      setEmailError("");
      void queryClient.invalidateQueries({
        queryKey: ["admin", currentUser?.id, "allowed-emails"],
      });
    },
    onError: (error) => {
      if (handleAdminRequired(error)) return;
      setEmailError(
        error instanceof ApiError && error.status === 409
          ? "This email is already allowed."
          : getErrorMessage(error),
      );
    },
  });
  const deleteEmailMutation = useMutation({
    mutationFn: (emailId: string) =>
      deleteAllowedEmailRequest({ accessToken: accessToken!, emailId }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({
        queryKey: ["admin", currentUser?.id, "allowed-emails"],
      });
      try {
        const result = await getAllowedEmailsRequest({
          accessToken: accessToken!,
          page: emailPage,
          limit: emailLimit,
        });
        if (!result.items.length && emailPage > 1)
          setEmailPage(Math.max(1, emailPage - 1));
      } catch {
        // The list query reports the failed refresh while the delete remains successful.
      }
    },
    onError: (error) => {
      if (error instanceof ApiError && error.status === 404) {
        void queryClient.invalidateQueries({
          queryKey: ["admin", currentUser?.id, "allowed-emails"],
        });
      }
      handleAdminRequired(error);
    },
  });
  const userMutation = useMutation({
    mutationKey: userAccessMutationKey,
    scope: {
      id: `admin-user-access-${currentUser?.id ?? "unknown"}`,
    },
    mutationFn: async ({
      user,
      action,
    }: {
      user: AdminUser;
      action: "block" | "unblock" | "term";
    }) => {
      if (action === "term") {
        const value = termUnit === "UNLIMITED" ? undefined : Number(termValue);
        return updateAdminUserAccessRequest({
          accessToken: accessToken!,
          userId: user.id,
          unit: termUnit,
          value,
        });
      }
      return setAdminUserBlockedRequest({
        accessToken: accessToken!,
        userId: user.id,
        blocked: action === "block",
      });
    },
    onSuccess: async (updatedAccess, { action }) => {
      const queryKey = ["admin", currentUser?.id, "users"];
      await queryClient.cancelQueries({ queryKey });
      queryClient.setQueriesData<Paginated<AdminUser>>(
        { queryKey },
        (cachedUsers) => {
          if (!cachedUsers) return cachedUsers;

          return {
            ...cachedUsers,
            items: cachedUsers.items.map((cachedUser) =>
              cachedUser.id === updatedAccess.id
                ? {
                    ...cachedUser,
                    ...updatedAccess,
                    sessions: action === "block" ? [] : cachedUser.sessions,
                  }
                : cachedUser,
            ),
          };
        },
      );
      setUsersNotice("");
      setDialogAction(null);
      setSelectedUser(null);
      await queryClient.invalidateQueries({ queryKey });
    },
    onError: (error, { user }) => {
      if (error instanceof ApiError && error.status === 404) {
        const queryKey = ["admin", currentUser?.id, "users"];
        queryClient.setQueriesData<Paginated<AdminUser>>(
          { queryKey },
          (cachedUsers) => {
            if (!cachedUsers) return cachedUsers;
            const userWasCached = cachedUsers.items.some(
              (cachedUser) => cachedUser.id === user.id,
            );

            return {
              ...cachedUsers,
              items: cachedUsers.items.filter(
                (cachedUser) => cachedUser.id !== user.id,
              ),
              total: Math.max(0, cachedUsers.total - (userWasCached ? 1 : 0)),
            };
          },
        );
        setUsersNotice(
          "This account no longer exists. The user list was updated.",
        );
        setDialogAction(null);
        setSelectedUser(null);
        void queryClient.invalidateQueries({ queryKey });
        return;
      }

      if (
        error instanceof ApiError &&
        error.code === "ADMIN_ACCOUNT_PROTECTED"
      ) {
        void queryClient.invalidateQueries({
          queryKey: ["admin", currentUser?.id, "users"],
        });
        return;
      }

      handleAdminRequired(error);
    },
    onSettled: () => {
      userMutationPendingRef.current = false;
      setIsUserMutationLocked(false);
    },
  });
  const isUserAccessMutationPending =
    activeUserAccessMutations > 0 || userMutation.isPending;

  if (!isAuthReady || !isAdmin) return null;

  function openAction(
    user: AdminUser,
    action: NonNullable<typeof dialogAction>,
  ) {
    if (userMutationPendingRef.current || isUserAccessMutationPending) return;

    setSelectedUser(user);
    setDialogAction(action);
    setTermError("");
  }

  function renderUserActions(user: AdminUser) {
    return (
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon"
              className="text-muted-foreground"
              aria-label={`Actions for ${user.email}`}
              disabled={isUserMutationLocked || isUserAccessMutationPending}
            />
          }
        >
          <MoreHorizontalIcon />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-44">
          <DropdownMenuItem onClick={() => openAction(user, "sessions")}>
            View sessions
          </DropdownMenuItem>
          <DropdownMenuItem onClick={() => openAction(user, "term")}>
            Set access term
          </DropdownMenuItem>
          {user.blockedAt ? (
            <DropdownMenuItem onClick={() => openAction(user, "unblock")}>
              Unblock user
            </DropdownMenuItem>
          ) : (
            <DropdownMenuItem
              variant="destructive"
              onClick={() => openAction(user, "block")}
            >
              Block user
            </DropdownMenuItem>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }

  function saveTerm() {
    if (
      !selectedUser ||
      userMutationPendingRef.current ||
      isUserAccessMutationPending
    ) {
      return;
    }
    if (termUnit !== "UNLIMITED") {
      const result = accessTermValueSchema.safeParse(Number(termValue));
      if (!result.success) {
        setTermError(
          result.error.issues[0]?.message ?? "Enter a valid duration.",
        );
        return;
      }
    }
    userMutationPendingRef.current = true;
    setIsUserMutationLocked(true);
    userMutation.mutate({ user: selectedUser, action: "term" });
  }

  const pending =
    policyQuery.isPending || emailsQuery.isPending || usersQuery.isPending;
  const userItems = usersQuery.data?.items ?? [];

  return (
    <div className="space-y-8">
      <header className="space-y-2">
        <h2 className="text-3xl font-semibold tracking-tight">Admin Panel</h2>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Manage registration access and user accounts.
        </p>
      </header>

      {pending ? (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <LoaderCircleIcon className="size-4 animate-spin" />
          Loading admin data...
        </div>
      ) : null}

      <Section
        title="Registration policy"
        description="Choose who can create a new account. Existing accounts are managed separately below."
      >
        {policyQuery.isError ? (
          <AuthInlineMessage
            variant="error"
            title="Registration policy unavailable"
          >
            <div className="flex flex-wrap items-center gap-3">
              <span>{getErrorMessage(policyQuery.error)}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={policyQuery.isFetching}
                onClick={() => void policyQuery.refetch()}
              >
                {policyQuery.isFetching ? "Retrying..." : "Retry"}
              </Button>
            </div>
          </AuthInlineMessage>
        ) : null}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end">
          <div className="grid gap-2">
            <Label htmlFor="registration-mode">Registration mode</Label>
            <Select
              value={mode}
              disabled={!policyQuery.data || policyMutation.isPending}
              onValueChange={(value) => setModeDraft(value as RegistrationMode)}
            >
              <SelectTrigger
                id="registration-mode"
                className="data-[size=default]:h-11 min-w-52 rounded-lg border-border/70 bg-background px-3 text-sm shadow-sm shadow-black/[0.02]"
              >
                <SelectValue>
                  {mode === "OPEN" ? "Open" : "Restricted"}
                </SelectValue>
              </SelectTrigger>
              <SelectContent
                side="bottom"
                align="start"
                alignItemWithTrigger={false}
                className="min-w-52 rounded-lg border border-border/70 p-1 shadow-md"
              >
                <SelectItem value="RESTRICTED" className="h-10 rounded-md px-3">
                  Restricted
                </SelectItem>
                <SelectItem value="OPEN" className="h-10 rounded-md px-3">
                  Open
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <Button
            className="w-24 justify-center"
            disabled={
              !queryEnabled ||
              policyMutation.isPending ||
              !policyQuery.data ||
              mode === policyQuery.data.mode
            }
            onClick={() => policyMutation.mutate(mode)}
          >
            {policyMutation.isPending ? "Saving..." : "Save policy"}
          </Button>
          <p
            className="h-4 w-52 shrink-0 whitespace-nowrap text-xs text-muted-foreground"
            aria-live="polite"
          >
            {policyQuery.data?.updatedAt
              ? `Updated ${formatDate(policyQuery.data.updatedAt)}`
              : null}
          </p>
        </div>
        {policyMutation.isError ? (
          <AuthInlineMessage variant="error" title="Could not update policy">
            {getErrorMessage(policyMutation.error)}
          </AuthInlineMessage>
        ) : null}
      </Section>

      <Section
        title="Allowed emails"
        description="In Restricted mode, these email addresses can register. Removing one does not affect existing accounts."
      >
        <form
          className="grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:gap-x-3"
          onSubmit={(event) => {
            event.preventDefault();
            const normalized = email.trim().toLowerCase();
            if (normalized === protectedAdminEmail) {
              setEmailError(
                "Your administrator account can register without an allowlist entry.",
              );
              return;
            }
            const result = allowedEmailSchema.safeParse(normalized);
            if (!result.success) {
              setEmailError(
                result.error.issues[0]?.message ??
                  "Enter a valid email address.",
              );
              return;
            }
            addEmailMutation.mutate(result.data);
          }}
        >
          <Label
            htmlFor="allowed-email"
            className="sm:col-start-1 sm:row-start-1"
          >
            Email address
          </Label>
          <Input
            id="allowed-email"
            type="email"
            value={email}
            className="h-12 rounded-xl text-base sm:col-start-1 sm:row-start-2"
            onChange={(event) => {
              setEmail(event.target.value);
              setEmailError("");
            }}
          />
          <Button
            type="submit"
            className="sm:col-start-2 sm:row-start-2 sm:self-center"
            disabled={!queryEnabled || addEmailMutation.isPending}
          >
            {addEmailMutation.isPending ? "Adding..." : "Add email"}
          </Button>
        </form>
        {emailError ? (
          <AuthInlineMessage variant="error" title="Email was not added">
            {emailError}
          </AuthInlineMessage>
        ) : null}
        {emailsQuery.isError ? (
          <AuthInlineMessage variant="error" title="Allowed emails unavailable">
            <div className="flex flex-wrap items-center gap-3">
              <span>{getErrorMessage(emailsQuery.error)}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={emailsQuery.isFetching}
                onClick={() => void emailsQuery.refetch()}
              >
                {emailsQuery.isFetching ? "Retrying..." : "Retry"}
              </Button>
            </div>
          </AuthInlineMessage>
        ) : null}
        <div className="overflow-hidden rounded-2xl border border-border/80">
          <Table className="table-fixed w-full">
            <TableHeader className="bg-muted/35">
              <TableRow className="hover:bg-transparent">
                <TableHead className="h-12 w-[52%] px-3 sm:px-5">
                  Email
                </TableHead>
                <TableHead className="w-[32%] px-2 sm:px-4">Added</TableHead>
                <TableHead className="w-[16%] px-1 sm:px-2" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleAllowedEmailItems.map((item) => (
                <TableRow key={item.id}>
                  <TableCell className="truncate px-5 py-4 font-medium">
                    {item.email}
                  </TableCell>
                  <TableCell
                    className="px-2 text-muted-foreground sm:px-4"
                    title={formatDate(item.createdAt)}
                  >
                    <DateTimeDisplay value={item.createdAt} />
                  </TableCell>
                  <TableCell className="px-1 text-center sm:px-2">
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            className="text-muted-foreground"
                            aria-label={`Open actions for ${item.email}`}
                            disabled={deleteEmailMutation.isPending}
                          />
                        }
                      >
                        <MoreHorizontalIcon className="size-4" />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent
                        align="end"
                        sideOffset={8}
                        className="min-w-36 rounded-xl"
                      >
                        <DropdownMenuItem
                          variant="destructive"
                          className="data-[highlighted]:text-destructive data-[highlighted]:*:[svg]:text-destructive hover:*:[svg]:text-destructive focus:*:[svg]:text-destructive"
                          onClick={() => setEmailToDelete(item)}
                        >
                          <Trash2Icon className="size-4" />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </TableRow>
              ))}
              {!emailsQuery.isPending && !visibleAllowedEmailItems.length ? (
                <TableRow>
                  <TableCell
                    colSpan={3}
                    className="px-5 py-8 text-center text-muted-foreground"
                  >
                    No allowed emails found.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
        {deleteEmailMutation.isError ? (
          <AuthInlineMessage variant="error" title="Could not delete email">
            {deleteEmailMutation.error.message}
          </AuthInlineMessage>
        ) : null}
        <Pagination
          page={emailPage}
          limit={emailLimit}
          total={visibleAllowedEmailTotal}
          pageCount={allowedEmailPageCount}
          rangeStart={visibleEmailRangeStart}
          rangeEnd={visibleEmailRangeEnd}
          onPageChange={setEmailPage}
          onLimitChange={(value) => {
            setEmailLimit(value);
            setEmailPage(1);
          }}
        />
      </Section>

      <Section
        title="Users"
        description="Search accounts, view session details, set access duration, and block or unblock users."
      >
        {usersNotice ? (
          <AuthInlineMessage variant="info" title="User list updated">
            {usersNotice}
          </AuthInlineMessage>
        ) : null}
        <div className="relative w-full">
          <SearchIcon className="absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            aria-label="Search users"
            className="h-12 w-full rounded-xl pl-9 text-base"
            value={searchInput}
            maxLength={100}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder="Search name or email"
          />
        </div>
        {usersQuery.isError ? (
          <AuthInlineMessage variant="error" title="Users unavailable">
            <div className="flex flex-wrap items-center gap-3">
              <span>{getErrorMessage(usersQuery.error)}</span>
              <Button
                variant="outline"
                size="sm"
                disabled={usersQuery.isFetching}
                onClick={() => void usersQuery.refetch()}
              >
                {usersQuery.isFetching ? "Retrying..." : "Retry"}
              </Button>
            </div>
          </AuthInlineMessage>
        ) : null}
        <div className="space-y-3 xl:hidden">
          {userItems.map((user) => {
            const activeSession = user.sessions.find(
              (session) => session.isActive,
            );
            const device = activeSession?.device.trim() || "Unknown device";
            const location = activeSession?.location?.trim() || "—";

            return (
              <article
                key={user.id}
                className="rounded-xl border border-border/80 p-4"
              >
                <div className="flex min-w-0 items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="break-words font-medium">
                      {user.firstName} {user.lastName}
                    </p>
                    <p className="break-all text-xs text-muted-foreground">
                      {user.email}
                    </p>
                  </div>
                  <div className="shrink-0">{renderUserActions(user)}</div>
                </div>
                <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
                  <div className="col-span-2 min-w-0">
                    <dt className="text-xs text-muted-foreground">Device</dt>
                    <dd className="mt-1 flex min-w-0 items-center gap-2">
                      <LaptopIcon className="size-4 shrink-0 text-sidebar-primary" />
                      <span className="min-w-0 break-words font-medium">
                        {device}
                      </span>
                      {activeSession ? (
                        <span className="shrink-0 rounded-full bg-sidebar-primary/10 px-2 py-0.5 text-xs font-medium text-sidebar-primary">
                          Active
                        </span>
                      ) : null}
                    </dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Location</dt>
                    <dd className="mt-1 break-words" title={location}>
                      {location}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Access</dt>
                    <dd className="mt-1">
                      <UserAccessBadge blocked={Boolean(user.blockedAt)} />
                    </dd>
                  </div>
                  <div>
                    <dt className="text-xs text-muted-foreground">Sessions</dt>
                    <dd className="mt-1">{user.sessions.length}</dd>
                  </div>
                  <div className="min-w-0">
                    <dt className="text-xs text-muted-foreground">Expires</dt>
                    <dd className="mt-1">
                      <DateTimeDisplay value={user.accessExpiresAt} />
                    </dd>
                  </div>
                </dl>
              </article>
            );
          })}
          {!usersQuery.isPending && !userItems.length ? (
            <p className="rounded-xl border border-border/80 py-8 text-center text-sm text-muted-foreground">
              No users found.
            </p>
          ) : null}
        </div>
        <div className="hidden overflow-hidden rounded-2xl border border-border/80 xl:block">
          <Table className="table-fixed w-full">
            <TableHeader className="bg-muted/35">
              <TableRow className="hover:bg-transparent">
                <TableHead className="h-14 w-[15%] px-4 text-sm">
                  User
                </TableHead>
                <TableHead className="h-14 w-[30%] px-4 text-sm">
                  Device
                </TableHead>
                <TableHead className="h-14 w-[12%] px-4 text-sm">
                  Location
                </TableHead>
                <TableHead className="h-14 w-[9%] px-2 text-sm">
                  Access
                </TableHead>
                <TableHead className="h-14 w-[19%] px-3 text-sm">
                  Expires
                </TableHead>
                <TableHead className="h-14 w-[7%] whitespace-normal px-1 text-xs">
                  Sessions
                </TableHead>
                <TableHead className="h-14 w-[8%] px-2" />
              </TableRow>
            </TableHeader>
            <TableBody>
              {userItems.map((user) => {
                const activeSession = user.sessions.find(
                  (session) => session.isActive,
                );

                return (
                  <TableRow key={user.id} className="hover:bg-transparent">
                    <TableCell className="px-4 py-5">
                      <div className="truncate font-medium">
                        {user.firstName} {user.lastName}
                      </div>
                      <div className="truncate text-xs text-muted-foreground">
                        {user.email}
                      </div>
                    </TableCell>
                    <TableCell className="px-4 py-5">
                      {activeSession ? (
                        <div className="flex min-w-0 items-center gap-3">
                          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-sidebar-primary/10 text-sidebar-primary">
                            <LaptopIcon className="size-4" />
                          </div>
                          <span
                            className="min-w-0 truncate font-medium"
                            title={
                              activeSession.device.trim() || "Unknown device"
                            }
                          >
                            {activeSession.device.trim() || "Unknown device"}
                          </span>
                          <span className="shrink-0 rounded-full bg-sidebar-primary/10 px-2.5 py-0.5 text-xs font-medium text-sidebar-primary">
                            Active
                          </span>
                        </div>
                      ) : (
                        <span className="text-muted-foreground">—</span>
                      )}
                    </TableCell>
                    <TableCell
                      className="truncate px-4 py-5 text-muted-foreground"
                      title={activeSession?.location?.trim() || "—"}
                    >
                      {activeSession?.location?.trim() || "—"}
                    </TableCell>
                    <TableCell className="px-2 py-5">
                      <UserAccessBadge blocked={Boolean(user.blockedAt)} />
                    </TableCell>
                    <TableCell
                      className="px-3 py-5 text-muted-foreground"
                      title={formatDate(user.accessExpiresAt)}
                    >
                      <DateTimeDisplay value={user.accessExpiresAt} />
                    </TableCell>
                    <TableCell className="px-2 py-5">
                      {user.sessions.length}
                    </TableCell>
                    <TableCell className="px-2 py-5 text-center">
                      {renderUserActions(user)}
                    </TableCell>
                  </TableRow>
                );
              })}
              {!usersQuery.isPending && !userItems.length ? (
                <TableRow>
                  <TableCell
                    colSpan={6}
                    className="px-5 py-8 text-center text-muted-foreground"
                  >
                    No users found.
                  </TableCell>
                </TableRow>
              ) : null}
            </TableBody>
          </Table>
        </div>
        <Pagination
          page={usersPage}
          limit={usersLimit}
          total={knownUsersTotal}
          pageCount={usersPageCount}
          onPageChange={setUsersPage}
          onLimitChange={(value) => {
            setUsersLimit(value);
            setUsersPage(1);
          }}
        />
      </Section>

      <Dialog
        open={Boolean(dialogAction)}
        onOpenChange={(open) => {
          if (!open) {
            if (userMutationPendingRef.current || isUserAccessMutationPending)
              return;
            setDialogAction(null);
            setSelectedUser(null);
          }
        }}
      >
        <DialogContent className="max-h-[85vh] overflow-y-auto rounded-2xl sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>
              {dialogAction === "sessions"
                ? "Active sessions"
                : dialogAction === "term"
                  ? "Set access term"
                  : dialogAction === "block"
                    ? "Block user"
                    : "Unblock user"}
            </DialogTitle>
            <DialogDescription>
              {selectedUser
                ? `${selectedUser.firstName} ${selectedUser.lastName} · ${selectedUser.email}`
                : "Manage user access."}
            </DialogDescription>
          </DialogHeader>
          {dialogAction === "sessions" && selectedUser ? (
            <div className="space-y-3">
              {selectedUser.sessions.length ? (
                selectedUser.sessions.map((session) => (
                  <SessionCard key={session.id} session={session} />
                ))
              ) : (
                <p className="py-5 text-center text-sm text-muted-foreground">
                  No active sessions.
                </p>
              )}
            </div>
          ) : null}
          {dialogAction === "term" ? (
            <div className="space-y-4">
              <div className="grid gap-2">
                <Label htmlFor="access-unit">Access duration</Label>
                <Select
                  value={termUnit}
                  onValueChange={(value) =>
                    setTermUnit(value as AccessTermUnit)
                  }
                >
                  <SelectTrigger id="access-unit">
                    <SelectValue>
                      {termUnit === "UNLIMITED"
                        ? "Unlimited"
                        : termUnit === "DAYS"
                          ? "Days"
                          : "Months"}
                    </SelectValue>
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="DAYS">Days</SelectItem>
                    <SelectItem value="MONTHS">Months</SelectItem>
                    <SelectItem value="UNLIMITED">Unlimited</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              {termUnit !== "UNLIMITED" ? (
                <div className="grid gap-2">
                  <Label htmlFor="term-value">
                    Number of {termUnit.toLowerCase()}
                  </Label>
                  <Input
                    id="term-value"
                    type="number"
                    min="1"
                    step="1"
                    value={termValue}
                    onChange={(event) => setTermValue(event.target.value)}
                  />
                </div>
              ) : null}
              <p className="text-sm text-muted-foreground">
                The new duration starts when the server saves it. Changing the
                duration does not unblock a blocked account.
              </p>
              {termError ? (
                <AuthInlineMessage variant="error" title="Invalid duration">
                  {termError}
                </AuthInlineMessage>
              ) : null}
            </div>
          ) : null}
          {dialogAction === "block" ? (
            <p className="text-sm text-muted-foreground">
              Blocking this account revokes its active sessions and pending
              two-factor requests. Its account and access term remain.
            </p>
          ) : null}
          {dialogAction === "unblock" ? (
            <p className="text-sm text-muted-foreground">
              Unblocking allows the user to sign in again. They must create a
              new session. An expired access term remains expired.
            </p>
          ) : null}
          {userMutation.isError ? (
            <AuthInlineMessage
              variant="error"
              title="Could not update user access"
            >
              {getErrorMessage(userMutation.error)}
            </AuthInlineMessage>
          ) : null}
          <DialogFooter>
            <Button
              variant="outline"
              disabled={isUserMutationLocked || isUserAccessMutationPending}
              onClick={() => {
                if (userMutationPendingRef.current) return;
                setDialogAction(null);
                setSelectedUser(null);
              }}
            >
              Close
            </Button>
            {dialogAction === "term" ? (
              <Button
                disabled={isUserMutationLocked || isUserAccessMutationPending}
                onClick={saveTerm}
              >
                {userMutation.isPending ? "Saving..." : "Save term"}
              </Button>
            ) : null}
            {dialogAction === "block" || dialogAction === "unblock" ? (
              <Button
                variant={dialogAction === "block" ? "destructive" : "default"}
                disabled={isUserMutationLocked || userMutation.isPending}
                onClick={() => {
                  if (
                    !selectedUser ||
                    userMutationPendingRef.current ||
                    isUserAccessMutationPending
                  ) {
                    return;
                  }
                  userMutationPendingRef.current = true;
                  setIsUserMutationLocked(true);
                  userMutation.mutate({
                    user: selectedUser,
                    action: dialogAction,
                  });
                }}
              >
                {userMutation.isPending
                  ? "Updating..."
                  : dialogAction === "block"
                    ? "Block user"
                    : "Unblock user"}
              </Button>
            ) : null}
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog
        open={Boolean(emailToDelete)}
        onOpenChange={(open) => {
          if (!open) setEmailToDelete(null);
        }}
      >
        <DialogContent className="rounded-2xl sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Delete allowed email?</DialogTitle>
            <DialogDescription>
              This will remove {emailToDelete?.email} from the allowed
              registration list. Existing accounts are unaffected.
            </DialogDescription>
          </DialogHeader>
          {deleteEmailMutation.isError ? (
            <AuthInlineMessage variant="error" title="Could not delete email">
              {deleteEmailMutation.error.message}
            </AuthInlineMessage>
          ) : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setEmailToDelete(null)}>
              Cancel
            </Button>
            <Button
              variant="destructive"
              disabled={deleteEmailMutation.isPending}
              onClick={() => {
                if (emailToDelete) {
                  deleteEmailMutation.mutate(emailToDelete.id, {
                    onSuccess: () => setEmailToDelete(null),
                  });
                }
              }}
            >
              {deleteEmailMutation.isPending ? "Deleting..." : "Delete"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

function SessionCard({ session }: { session: AdminUserSession }) {
  return (
    <div className="grid gap-2 rounded-xl border border-border/70 p-4 text-sm sm:grid-cols-2">
      <div>
        <span className="font-medium">Device / OS</span>
        <p className="text-muted-foreground">
          {session.device || "Unknown device"}
        </p>
      </div>
      <div>
        <span className="font-medium">Location</span>
        <p className="text-muted-foreground">
          {session.location?.trim() || "Unknown"}
        </p>
      </div>
      <div>
        <span className="font-medium">Created</span>
        <p className="text-muted-foreground">{formatDate(session.createdAt)}</p>
      </div>
      <div>
        <span className="font-medium">Last active</span>
        <p className="text-muted-foreground">{formatDate(session.updatedAt)}</p>
      </div>
      <div>
        <span className="font-medium">Status</span>
        <p className="text-muted-foreground">
          {session.isActive ? "Active" : "Inactive"}
        </p>
      </div>
    </div>
  );
}
