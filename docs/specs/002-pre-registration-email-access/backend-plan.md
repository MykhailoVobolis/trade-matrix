# Backend PLAN_ONLY: pending access terms for Allowed emails

## Metadata

| Field             | Value                                                                                                 |
| ----------------- | ----------------------------------------------------------------------------------------------------- |
| Related task      | `docs/specs/002-pre-registration-email-access/spec.md`                                                |
| Mode              | PLAN_ONLY                                                                                             |
| Status            | PLAN_ONLY; updated contract supplied, implementation not approved                                     |
| Backend reference | `feature/role-based-access-registration`, commit `3cb24ea`; compared with `develop`, commit `211cea7` |

## Objective

Extend backend registration and admin allowlist behavior so an administrator can set and change an access duration only through Allowed emails. Before registration, the value is a pending term; after registration, that same allowlist row is the only UI entry point for changing the linked account's duration. The term starts after successful email verification or first verified Google account creation/confirmation and is applied once.

There is no pre-registration block state or block endpoint by email. Keep account block/unblock under the existing user-ID endpoints and available for every registered user, whether or not the email is in the allowlist.

This document describes backend work only. It does not authorize or implement backend changes.

## Updated contract supplied by the user

The earlier contract at commit `19ffc98` described `AllowedEmail { id, email, createdAt }` and `POST { email }`. The updated PLAN_ONLY contract at commit `3cb24ea` adds:

- `AllowedEmail.accessTerm: { state, unit, value, appliedAt }` and a nullable linked `user` containing `emailVerified`, `accessExpiresAt`, `blockedAt`, and `accessStatus`.
- `POST /api/admin/allowed-emails` accepts optional `accessTerm`; for a non-admin email, an omitted term preserves an existing user's access and defaults a new unregistered record to pending `UNLIMITED`. The `ADMIN_EMAIL` no-term exception is only for old clients.
- `PATCH /api/admin/allowed-emails/:id/access-term` changes pending duration or the linked account's current expiration.
- `DELETE /api/admin/allowed-emails/:id` removes the allowlist and pending configuration but leaves an existing account and its sessions/access unchanged.
- Existing user-ID access-term endpoint remains for compatibility; the frontend workflow changes terms only through Allowed emails.
- Block/unblock remains on user-ID endpoints and works for every registered account, independent of allowlist membership.

The user confirms the required migration has already been completed. The backend repository is outside this workspace, so the schema, migration result, and endpoint implementation have not been independently verified here; treat migration work as complete and verify its result rather than creating or rerunning it.

## Required backend changes

### 1. Verify pending-term persistence and the completed migration

Inspect the backend implementation of the supplied `accessTerm` model and confirm the migration reported as complete. Do not rerun or recreate a migration without checking the actual backend schema. Verify that legacy data is represented unambiguously and that existing user `accessExpiresAt`, `blockedAt`, sessions, and 2FA state were preserved.

The persisted state must distinguish `PENDING` from `APPLIED` and `UNLIMITED` from a pending limited term. The supplied contract defines:

- `UNLIMITED` with no numeric value;
- `DAYS` with a positive safe integer value;
- `MONTHS` with a positive safe integer value.

Do not add a pre-registration `blocked` flag. New allowlist rows remain registration-eligible. Preserve email trimming and lowercase normalization and existing duplicate `409` behavior.

### 2. Extend the admin allowlist contract

The updated contract specifies these request shapes:

```json
{
  "email": "user@example.com",
  "accessTerm": { "unit": "DAYS", "value": 14 }
}
```

For unlimited access:

```json
{
  "email": "user@example.com",
  "accessTerm": { "unit": "UNLIMITED" }
}
```

The updated contract defines the following behavior; verify the backend implementation matches it:

1. `POST /api/admin/allowed-emails` validates email and optional term. For a non-admin email, an omitted term creates pending `UNLIMITED` only when there is no existing account; for an existing account it preserves access. An explicit term for a confirmed user updates expiration immediately without changing block state; for an unconfirmed user it remains pending until confirmation.
2. `GET /api/admin/allowed-emails` returns the configured term state and linked account fields so the frontend can render pending and actual access separately.
3. `PATCH /api/admin/allowed-emails/:id/access-term` accepts the term input without an `accessTerm` wrapper. It changes pending duration or the linked account's expiration and never unblocks the account.
4. For `ADMIN_EMAIL`, explicit terms via POST/PATCH are rejected with `ADMIN_ACCOUNT_PROTECTED`. The no-term POST exception exists only for backward compatibility with old clients; the frontend must not use it and must continue hiding add/delete actions for this email.
5. `DELETE /api/admin/allowed-emails/:id` removes registration eligibility and pending configuration but does not change existing account access, block state, or sessions.
6. Preserve pagination, `email ASC`, duplicate detection, and distinct allowlist/user IDs.

The field names, endpoints, validation, and error codes are supplied in the updated contract. Confirm the backend Swagger/API documentation and runtime responses match commit `3cb24ea`.

Do not add a pre-registration Block/Unblock endpoint. `Allowed emails` owns term changes both before and after registration; `Users` remains the block/unblock surface for every registered user. The current per-user access-term endpoint may remain for compatibility with existing clients, but the updated frontend should change terms only through the Allowed emails workflow.

### 3. Apply the term exactly once after account confirmation

Use a single backend service/helper for assigning an access term to a new account and reuse the existing user access-term date calculation. Do not accept a frontend-calculated `accessExpiresAt`.

For each supported registration method:

- Email/password: apply after successful `/api/auth/register/verify`, not when `/api/auth/register` creates the unverified account.
- Google: apply on first creation of a verified account or first confirmation of an existing unverified account. Existing verified users, account linking, login, token refresh, and 2FA verification must not restart or extend the term.
- Apply the configured term when an allowlist row exists even if registration mode is `OPEN`; in `RESTRICTED`, the existing allowlist check remains the registration gate. Users without a configured allowlist row retain the current default access behavior.

Apply the user creation/access update and pending-term consumption marker in one database transaction (or equivalent atomic operation). Concurrent verification, Google callback, and admin changes must not apply a stale value twice. Keep the account's block state separate; this feature does not block an email before registration.

### 4. Preserve existing user administration

- Keep block/unblock endpoints and their response types unchanged. Retain the current per-user access-term endpoint for API compatibility unless repository usage analysis shows it can be safely retired; route new frontend term changes through the allowlist-ID operation.
- Keep block/unblock available to admins for all users returned by `GET /api/admin/users`, independently of allowlist membership.
- Preserve existing consequences: block sets `blockedAt`, revokes sessions and pending 2FA; unblock clears the block but does not restore sessions or reset/extend the access term.
- Continue protecting the configured administrator from block/unblock and access-term changes with `ADMIN_ACCOUNT_PROTECTED`.
- Do not make registration eligibility or a pending allowlist term block an existing user's sign-in; existing-account decisions continue to use the account's current access state.

### 5. Verify the completed migration and rollout behavior

The user reports the migration is complete. Verify its results in the backend repository before rollout; do not repeat it blindly. Confirm:

- Legacy records have a defined `accessTerm.state/unit/value` and are not accidentally reapplied.
- Existing account fields (`accessExpiresAt`, `blockedAt`), sessions, and 2FA state are unchanged.
- A row linked to an existing user uses a stable account ID association.
- Legacy clients may continue sending `{ email }`; for `ADMIN_EMAIL` this no-term compatibility exception is for old clients only, and explicit terms remain protected.
- Deploy the backend implementation before the frontend starts sending `accessTerm`.

The contract returns a linked `user`; verify its association remains stable if a user's email changes. Users continues to display Access/Expires but exposes only block/unblock actions; those actions remain available when no allowlist row exists.

## Backend implementation sequence

1. Inspect the backend branch/commit, repository instructions, persistence model, registration services, current access-term helper, admin controller/service, OpenAPI generation, and relevant tests.
2. Compare the backend DTO/API and runtime behavior with the supplied, agreed contract `3cb24ea`.
3. Verify the already completed migration and persisted fields; do not create or rerun a migration. Confirm legacy defaults and that existing account access was not modified.
4. Extend allowed-email DTO validation, service, controller, response model, and OpenAPI examples. Preserve admin guards, pagination, duplicate `409`, and delete `404`.
5. Add an idempotent access-term application service and integrate it with verified email registration and first-time Google account creation.
6. Add transaction/idempotency handling for concurrent registration and allowlist changes.
7. Keep user-level block/unblock unchanged and verify they continue to work for users with no allowlist row. Route frontend duration changes only through Allowed emails; retain or deprecate the old user-level duration endpoint according to backend compatibility needs.
8. Add or update unit, controller/service, and auth-flow tests; run backend lint, type checking, tests, and build per that repository's instructions. Verify migration state without rerunning it.
9. Publish the final backend contract and example responses; deploy the backend before enabling the frontend form/table changes.

## Acceptance criteria for backend

- `POST /api/admin/allowed-emails` accepts a validated access term. For non-admin emails, an omitted term preserves an existing account and creates pending `UNLIMITED` for a new email; the `ADMIN_EMAIL` no-term exception is limited to old clients.
- `GET /api/admin/allowed-emails` distinguishes a pending term from an applied account expiration and returns account Access/Expires for linked users; the fields are documented and agreed with the frontend.
- `PATCH /api/admin/allowed-emails/:id/access-term` changes a pending term or linked account expiration, never changing `blockedAt`.
- Adding a registered user's email with an explicit term creates a link and updates only its duration; adding it without a term preserves existing account access.
- An unverified email-registration attempt does not consume the term. Email/password applies the term after `/api/auth/register/verify`; Google applies it on first verified-account creation or first confirmation of an existing unverified account. Each path applies it once.
- First-time Google registration applies the same configured term once. Existing-user login, linking, 2FA, refresh, resend, retries, and callback replay do not reapply it.
- `DAYS`, `MONTHS`, and `UNLIMITED` calculations match the existing user access-term rules and use server time.
- The pending term is applied atomically with the registration state; concurrent changes cannot apply an obsolete or duplicate term.
- Existing users' `accessExpiresAt`, `blockedAt`, sessions, and 2FA state remain unchanged by migration and by deleting an allowlist entry.
- Block/unblock still works for any registered user regardless of allowlist membership and preserves the supplied contract's session and 2FA behavior.
- User-level block/unblock remains available from Users; user-level duration changes are not exposed there. Allowed emails is the only frontend workflow for changing duration.
- `ADMIN_EMAIL` remains protected; only legacy clients may use POST without `accessTerm`, while explicit term operations are rejected. Admin guards and current allowlist pagination/order/error behavior remain intact.

## Remaining verification before backend rollout

Product decisions are resolved by the updated contract and the user's answers: activate the term after account confirmation; migration is already done; and the `ADMIN_EMAIL` no-term POST exception is for legacy clients only. Before rollout, inspect the backend repository to verify the implementation, migration outcome, generated API documentation, and runtime behavior against this contract. No backend implementation approval is implied by this PLAN_ONLY document.

## PLAN_ONLY boundary

No backend repository was modified or inspected beyond the supplied API contract. This plan does not select exact backend source files or ORM entities. It does not authorize implementation. The contract and product clarifications are documented; implementation requires the backend repository and a separate explicit authorization.
