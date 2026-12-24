# NomadHQ Firestore Security Specification (Phase 0 TDD)

## 1. Data Invariants

1. **Strict Per-User Isolation**: Every document lives under `/users/{userId}` (or one of its 10 record-level subcollections). No authenticated or unauthenticated user may read, list, create, update, or delete another user's documents.
2. **Verified Identity Only**: Every Firestore read and write requires `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId`.
3. **Master Gate Ownership**: Every subcollection document requires a valid parent `/users/{userId}` document whose `ownerId == request.auth.uid` (verified via `get()` on existing documents or `getAfter()` on atomic batch creation).
4. **Immutable Ownership & Creation Timestamps**: `ownerId` and `createdAt` can never be modified after creation (`incoming().ownerId == existing().ownerId && incoming().createdAt == existing().createdAt`).
5. **Server-Enforced Temporal Integrity**: `createdAt` must equal `request.time` on `create`, and `updatedAt` must equal `request.time` on both `create` and `update`. Client-provided timestamps are only accepted in the bounded `clientUpdatedAt` metadata string for offline conflict ordering.
6. **Path ID Integrity & Resource Exhaustion Prevention**: Every single-document path variable (`userId`, `settingId`, `destinationId`, `placeId`, `collectionId`, `planId`, `tripId`, `expenseId`, `logId`) must pass `isValidId()` (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), and every string and list field enforces explicit `.size()` bounds.
7. **Strict Key Allowlists & Action-Based Updates**: Every `create` checks both `hasAll(required)` and `hasOnly(allowed)`. Every `update` invokes `isValid[Entity](incoming())` first and uses `incoming().diff(existing()).affectedKeys().hasOnly(...)` per named action.
8. **Query Enforcer**: Every `allow list` rule enforces `resource.data.ownerId == request.auth.uid` so queries cannot bypass ownership checks.
9. **Relational Integrity for Expenses**: An `ExpenseRecord` cannot be created unless its referenced `tripId` exists (or is created in the same atomic batch via `existsAfter`) under `/users/{userId}/trips/{tripId}`.
10. **Restricted Third-Party API Compliance Gate**: `SavedPlaceRecord` explicitly rejects storing `coordinatesOrigin == 'google_places_api'` or restricted third-party coordinates so Google Places API coordinates can never be persisted to Cloud Firestore.

## 2. The "Dirty Dozen" Adversarial Payloads

All 12 payloads below MUST evaluate to `PERMISSION_DENIED`:

1. **Unauthenticated Read/Write**: `auth: null` attempting `create` on `/users/user-a/savedPlaces/place-1`.
2. **Unverified Email Spoofing**: `auth: { uid: "user-a", token: { email: "a@example.com", email_verified: false } }` attempting `create` on `/users/user-a`.
3. **Cross-Tenant PII/Data Read**: `auth: { uid: "user-b", token: { email_verified: true } }` attempting `get` on `/users/user-a/savedPlaces/place-1`.
4. **OwnerId Identity Spoofing**: `user-a` creating `/users/user-a/savedPlaces/place-1` with `{ ownerId: "user-b", ... }`.
5. **Shadow Ghost Field Injection**: `user-a` creating `/users/user-a/collections/col-1` with an undeclared field `{ isAdmin: true, isVerified: true }`.
6. **Immutable `createdAt` Tampering on Update**: `user-a` updating `/users/user-a/collections/col-1` while changing `createdAt`.
7. **Client Timestamp Forgery**: `user-a` creating `/users/user-a/collections/col-1` where `updatedAt != request.time`.
8. **ID Poisoning / Path Traversal**: `user-a` writing to `/users/user-a/savedPlaces/invalid$id!with*bad#chars` or a >128-character document ID.
9. **Resource Exhaustion / Value Poisoning**: `user-a` updating `notes` on a `SavedPlaceRecord` with a 50,000-character string (exceeding the 10,000-char limit) or `tags` list with >30 entries.
10. **Orphaned Expense Creation**: `user-a` creating `/users/user-a/expenses/exp-1` referencing a `tripId: "non-existent-trip"` that does not exist under `/users/user-a/trips/`.
11. **Restricted Google Places API Coordinate Persistence**: `user-a` creating `/users/user-a/savedPlaces/place-g1` with `{ coordinatesOrigin: "google_places_api", lat: 18.79, lng: 98.96 }`.
12. **Blanket List Query Bypass**: `user-b` running `list` on `/users/user-a/savedPlaces` or `user-a` querying documents whose `resource.data.ownerId != request.auth.uid`.
