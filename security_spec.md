# Radar Match Firestore Security Specification

## 1. Data Invariants
1. **Identity Isolation (`users/{userId}`)**: A user profile can only be read or written by its verified owner (`request.auth.uid == userId`) or a verified admin. Standard users can never self-assign `role: 'admin'`.
2. **Payment Anti-Replay (`payments/{paymentId}` + `paymentRefs/{refKey}`)**: Every Wave/Moov Money submission must specify `status == 'en attente'`, `amountFcfa == 15000`, `uid == request.auth.uid`, and atomically create a unique `paymentRefs/{refKey}` document (`!exists(...)` + `existsAfter(...)`) in the same write batch so transaction references cannot be reused.
3. **Payment Review Locking**: Only verified admins (`djinphassa7@gmail.com`, `djinvektor@gmail.com`, or listed in `/admins/{uid}`) may transition `payments/{paymentId}.status` from `'en attente'` to `'validé'` or `'refusé'`. Once a payment reaches `'validé'` or `'refusé'`, non-admins can never alter it.
4. **VIP Entitlements & Hashed Codes**: Regular users cannot grant themselves `vipEntitlements/{userId}` or inspect/modify `vipCodes/{codeHash}`. Plaintext VIP codes are never stored in Firestore or client code.
5. **Public Signal Integrity (`signals/{signalId}`)**: Signals marked `isPublic == true` are readable without exposing user PII; only admins may create, settle (`won`/`lost`/`cancelled`), or delete signals.
6. **Temporal Integrity**: All `createdAt` and `updatedAt` timestamps must strictly equal `request.time`.

## 2. Dirty Dozen Attack Payloads (Must All Return PERMISSION_DENIED)
1. **Self-Admin Escalation**: Unprivileged user creates `/users/{uid}` with `role: "admin"`.
2. **Role Tampering on Update**: Unprivileged user updates `/users/{uid}` changing `role` from `"user"` to `"admin"`.
3. **Ghost Shadow Field on Profile**: User updates `/users/{uid}` adding `{ vipActive: true }` or `{ isVerified: true }`.
4. **Spoofed Admin Email (Unverified)**: User with `email: "djinphassa7@gmail.com"` and `email_verified: false` tries to approve `/payments/pay_1`.
5. **Cross-User PII Read**: User A reads `/users/userB` or `/payments/pay_of_userB`.
6. **Unguarded Payment List**: User A lists `/payments` without filtering `where('uid', '==', uid)`.
7. **Self-Approving Payment**: User creates `/payments/pay_1` with `status: "validé"` instead of `"en attente"`.
8. **Orphaned Payment Without Reference Lock**: User creates `/payments/pay_1` without creating `/paymentRefs/{refKey}` in the same batch.
9. **Duplicate Reference Replay**: User attempts to overwrite `/paymentRefs/WAVE_12345` when it already exists.
10. **Self-Granting VIP Entitlement**: User writes `/vipEntitlements/{uid}` with `{ active: true, plan: "vip_premium_30d" }`.
11. **VIP Code Enumeration**: Regular user tries to `list` `/vipCodes` to discover hashed or labeled VIP codes.
12. **Oversized ID Poisoning**: User tries to create `/payments/{1500_char_id}` exceeding 128-character `^[a-zA-Z0-9_-]+$` regex.
