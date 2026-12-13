# SouqSpy Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants
1. **Paid-Only Ad Access**: Real ads in `/ads` and `/favorites` can NEVER be read by unauthenticated users or users whose `users/{uid}.plan == 'NONE'`.
2. **No Self-Privilege Escalation**: Users creating or updating their own `/users/{uid}` document can NEVER set `plan != 'NONE'`, increase `ai_credits`, or set `expires_at` to a future date. Only an Admin (`isAdmin()`) can activate plans, extend expiry, or add AI credits.
3. **PII Isolation**: `/users/{uid}`, `/payments_manual`, `/subscriptions`, `/ai_usage` contain PII (`gmail`) and can ONLY be read by the document owner (`uid == request.auth.uid`) or `isAdmin()`. Blanket `allow list: if isSignedIn()` is strictly forbidden.
4. **Immutable Audit & AI Usage Logs**: `/audit_logs` and `/ai_usage` cannot be updated or deleted by anyone (append-only).
5. **Admin Email Verification**: Admin identity strictly requires `request.auth.token.email_verified == true` AND matching either the bootstrapped admin (`maadcox52@gmail.com` / `admin@souqspy.com`) or the configured `settings/platform.admin_gmail` or `/admins/{uid}`.
6. **Dynamic Payment Methods & Duplicate Screenshot Lock**: Only `isAdmin()` can create, edit, pause, or delete `/payment_methods`. Every submitted receipt SHA-256 hash is locked atomically in `/payment_receipt_hashes/{hash}` (immutable create-once, zero PII) so no screenshot can ever be reused twice.

## 2. Dirty Dozen Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Self-Plan Escalation on Create**: `users/attacker` create with `{ plan: "AGENCY", ai_credits: 500 }` -> DENIED.
2. **Self-Plan Escalation on Update**: `users/victim` update `{ plan: "PRO" }` without atomic AI-verified receipt batch -> DENIED.
3. **Self-Credit Minting**: `users/victim` update `{ ai_credits: 999 }` (greater than existing) -> DENIED.
4. **Unpaid User Reading Ads**: User with `plan: "NONE"` reading `/ads/{adId}` -> DENIED.
5. **Unauthenticated User Listing Users**: Anonymous `list /users` -> DENIED.
6. **Cross-User PII Read**: User A `get /users/UserB` -> DENIED.
7. **Shadow Field Injection on User**: User A creates `/users/UserA` with extra ghost field `{ isAdmin: true }` -> DENIED (`hasOnly`).
8. **Fake Verified Email Spoof**: User with `email_verified: false` and `email: "admin@souqspy.com"` attempting admin write -> DENIED.
9. **Duplicate Receipt Reuse**: Re-submitting an existing SHA-256 hash in `/payment_receipt_hashes/{hash}` -> DENIED (`!exists`).
10. **Altering Approved Payment**: User updates `/payments_manual/p1` after creation -> DENIED.
11. **Non-Admin Creating Payment Method / Discount Code**: Regular user creates `/payment_methods/pm1` or `/discount_codes/FREE100` -> DENIED.
12. **Resource Poisoning via Oversized ID**: Creating `/favorites/{1500-char-id}` -> DENIED (`isValidId`).
