# Security Specification — DisplayPro ERP

## 1. Data Invariants
1. **Master Gate & Org Scope**: Every operational document (`products`, `dealers`, `sales`, `shipments`, `rma_claims`, `ledger_entries`, `settings`) belongs to `orgId == "default_store"` and is inaccessible to unauthenticated users, unverified emails, or inactive/suspended staff accounts.
2. **Role Separation (Admin vs Staff)**:
   - Only `isAdmin()` (bootstrapped owner email with verified email OR UID listed in `/admins/{uid}`) can create/delete products, alter pricing/landed costs, manage China shipments, approve/suspend users, or delete financial memos.
   - Regular staff (`active == true` in `/users/{uid}`) can process POS/wholesale sales, create dealers, collect payments, log RMA claims, and decrement `stockQty` via controlled `affectedKeys().hasOnly(...)` updates.
3. **Anti-Privilege-Escalation**: A non-admin user creating their own `/users/{uid}` profile MUST have `role == "staff"` and `active == false` and cannot update `role` or `active`.
4. **Immutable Audit Fields & Server Timestamps**: `createdBy`, `createdAt`, and `orgId` are immutable post-creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Terminal State Locking**: Once a `SaleMemo` has `paymentStatus == "paid"` or a `ChinaShipment` has `status == "received"` or an `RmaClaim` is resolved (`resolution != "pending"`), non-admin staff cannot modify the record.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Unauthenticated Product Read**: Anonymous client attempts `get /products/prod_1` -> `PERMISSION_DENIED`.
2. **Self-Admin Escalation on Signup**: Non-admin user creates `/users/{uid}` with `role: "admin", active: true` -> `PERMISSION_DENIED`.
3. **Self-Activation Update**: Pending staff updates `/users/{uid}` changing `active: true` -> `PERMISSION_DENIED`.
4. **Unverified Email Spoof**: User token with admin email but `email_verified: false` attempts write -> `PERMISSION_DENIED`.
5. **Shadow Field Injection on Product**: Create `/products/p1` with extra ghost field `isVerified: true` -> `PERMISSION_DENIED`.
6. **ID Poisoning**: Create `/products/a...200chars` or `/products/bad$id` -> `PERMISSION_DENIED`.
7. **Staff Price Tampering**: Non-admin staff attempts `update /products/p1` modifying `wholesalePrice` or `landedCostBdt` -> `PERMISSION_DENIED`.
8. **Timestamp Forgery**: Create `/sales/s1` with backdated client `createdAt` != `request.time` -> `PERMISSION_DENIED`.
9. **Identity Spoofing on Memo**: Staff creates `/sales/s1` with `createdBy: "other_uid"` -> `PERMISSION_DENIED`.
10. **Terminal Memo Modification**: Staff updates a `paymentStatus == "paid"` memo -> `PERMISSION_DENIED`.
11. **Oversized Array Attack on SaleMemo**: Create `/sales/s1` with `items` list exceeding 100 items or non-map first element -> `PERMISSION_DENIED`.
12. **PII Blanket Read**: Non-admin staff attempts `get /users/other_uid` or `list /users` -> `PERMISSION_DENIED`.
