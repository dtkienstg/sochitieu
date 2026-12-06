# Security Specification — Sổ Thu Chi (Cloud Accounts & Daily Ledger)

## 1. Data Invariants & Relationship Mapping
- **Master Source of Truth**: Firebase Authentication (`request.auth.uid`). Username-only accounts map deterministically to synthetic emails (`<username>@sothuchi.local`) without requiring email inbox verification.
- **Admin Role Authority**: Bootstrapped owner email (`kienm3525002@gstudent.ctu.edu.vn` strictly requiring `request.auth.token.email_verified == true`) or explicit presence of `/admins/{request.auth.uid}` (which only an existing admin may create). Self-assigned `role: "admin"` on `/accounts/{userId}` creation is strictly forbidden for non-admins.
- **Account Isolation & Lock Gate**:
  - `/accounts/{userId}` contains account identifiers (`username`, `email`, `displayName`) and is strictly readable only by `isOwner(userId)` or `isAdmin()`. Blanket `isSignedIn()` reads or lists are denied.
  - Non-admin users can only update their non-privileged profile & stats fields (`displayName`, `username`, `photoURL`, `currency`, `seededDemo`, `txCount`, `totalIncome`, `totalExpense`, `updatedAt`) and can never change `role` or `isActive`.
  - When an admin sets `isActive: false` on `/accounts/{userId}`, the account immediately loses read/write access to `/users/{userId}/transactions` and `/users/{userId}/budgets`.
- **Transaction & Budget Integrity**:
  - Every transaction and budget belongs to `{userId}` matching `userId == request.auth.uid` (or accessed by `isAdmin()` for audit/management), with strict type/range/regex checks and server timestamps (`request.time`).

## 2. The "Dirty Dozen" Payloads (Must Return `PERMISSION_DENIED`)
1. Unauthenticated transaction create (`auth == null`).
2. Non-admin user attempting to create an admin grant at `/admins/{uid}`.
3. Cross-user transaction create (`userB` writing under `/users/userA/transactions`).
4. Self-assigned admin privilege escalation (`userA` creating `/accounts/userA` with `role: "admin"`).
5. Non-admin mutating `isActive` or `role` on `/accounts/userA`.
6. Non-admin listing `/accounts` across all users (`allow list` must reject non-admins querying other users).
7. Locked sub-account (`isActive: false` in `/accounts/userA`) attempting to create or list transactions.
8. Shadow ghost field injection (`isVerified: true`) on transaction or account writes.
9. Negative or oversized transaction amount (`amount <= 0` or `> 100_000_000_000`).
10. Client-forged `createdAt` timestamp on create or mutating `createdAt` on update.
11. Unmodeled collection write (`/users/userA/shadow/doc1`) rejected by global default-deny catch-all.
12. Spoofed admin email (`kienm3525002@gstudent.ctu.edu.vn`) with `email_verified == false` attempting to read `/accounts`.
