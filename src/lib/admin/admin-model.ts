export type RegistrationMode = "RESTRICTED" | "OPEN";
export type UserAccessStatus = "BLOCKED" | "EXPIRED" | "ACTIVE" | "UNLIMITED";
export type AccessTermUnit = "DAYS" | "MONTHS" | "UNLIMITED";

export type RegistrationPolicy = {
  mode: RegistrationMode;
  updatedAt: string | null;
};

export type AllowedEmail = {
  id: string;
  email: string;
  createdAt: string;
};

export type Paginated<T> = {
  items: T[];
  total: number;
  page: number;
  limit: number;
};

export type AdminUserSession = {
  id: string;
  device: string;
  location: string | null;
  createdAt: string;
  updatedAt: string;
  isActive: boolean;
};

export type AdminUser = {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: "ADMIN" | "USER";
  emailVerified: boolean;
  accessExpiresAt: string | null;
  blockedAt: string | null;
  accessStatus: UserAccessStatus;
  sessions: AdminUserSession[];
};

export type AdminUserAccess = Pick<
  AdminUser,
  "id" | "accessExpiresAt" | "blockedAt" | "accessStatus"
>;
