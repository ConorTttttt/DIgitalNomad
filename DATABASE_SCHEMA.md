# NomadHQ Database Schema

NomadHQ maintains two aligned persistence layers:
1. **Local Storage (`localStorage`, primary)** — `nomadhq_local_state_v1` (`NomadAppState`) + `nomadhq_cloud_sync_meta_v1` (local sync outbox, dirty record keys, and delete tombstones).
   - `visitedPlaces`, `contacts`, `travelDocuments`, `packingLists` and `packingTemplates` (`DeviceOnlyRecords`) exist only here and in JSON backups. They are never written to Firestore, and a sync leaves them unchanged.
2. **Cloud Firestore (optional, Spark plan)** — Record-level per-user document hierarchy defined in `firebase-blueprint.json` and enforced by `firestore.rules` in named database `ai-studio-nomadhq-9de1b45b-868d-4b2b-9ef5-c29d0a3a9a68`.

---

## 1. Firestore Collection Hierarchy

All cloud data is isolated under `/users/{userId}` where `{userId}` strictly equals the authenticated user's verified Firebase Auth UID.

| Path | Blueprint Entity | Purpose |
| :--- | :--- | :--- |
| `/users/{userId}` | `UserSyncProfile` | Root ownership gate (`ownerId`, `schemaVersion`, `syncEnabled`, `lastSyncedAt`, `lastSyncedDevice`). |
| `/users/{userId}/settings/{settingId}` | `UserSettingsRecord` | Document `preferences`: stores `theme`, `preferences` map, and `exchangeRates` map. |
| `/users/{userId}/destinationMeta/{destinationId}` | `DestinationMetaRecord` | Per-destination `saved` boolean and `personalNotes` string so notes on different cities never conflict. |
| `/users/{userId}/customDestinations/{destinationId}` | `CustomDestinationRecord` | User-imported custom destinations (`city`, `country`, `continent`, `timeZone`, `lat`, `lng`, `summary`, `dataStatus`, `payload`). |
| `/users/{userId}/savedPlaces/{placeId}` | `SavedPlaceRecord` | Individual saved places with user-owned links, tags, pricing, collections, notes, optional `visitFrequency` (`daily`, `weekly`, `once`, `ignore`), optional user-owned pin coordinates, and optional ToS-exempt `googlePlaceId` / `googleReference`. |
| `/users/{userId}/collections/{collectionId}` | `PlaceCollectionRecord` | User-defined saved place collections (`name`, `description`, `destinationId`). |
| `/users/{userId}/lifestylePlans/{planId}` | `LifestylePlanRecord` | Monthly lifestyle cost/routine plans (`name`, `destinationId`, `city`, `country`, `isPreferred`, `items`). |
| `/users/{userId}/trips/{tripId}` | `TripRecord` | Multi-stay trip itineraries (`name`, `description`, `stays`). Expenses are stored separately below. |
| `/users/{userId}/expenses/{expenseId}` | `ExpenseRecord` | Individual trip expenses (`tripId`, `stayId`, `category`, `description`, `amount`, `currency`, `date`). Creating an expense requires parent `trips/{tripId}` to exist (or be created in the same batch). |
| `/users/{userId}/visaLogs/{logId}` | `VisaLogRecord` | User-entered visa stay duration logs (`country`, `entryDate`, `exitDate`, `countingRule`, `maxAllowedDays`, `notes`). |
| `/users/{userId}/researchItems/{itemId}` | `ResearchItemRecord` | Links and ideas to research (`title`, `url`, `notes`, `country`, `destinationId`, `addedAt`). `''` means not set. |

---

## 2. Common Record-Level Sync & Integrity Fields

Every subcollection record includes:
- `id` (`string`, `^[a-zA-Z0-9_\-]+$`, `1..128` chars): matches the document path ID and is immutable after creation.
- `ownerId` (`string`, `1..128` chars): must equal `request.auth.uid` and `{userId}`; immutable after creation.
- `deleted` (`boolean`): soft-delete tombstone flag (on all entity records except `settings/preferences`) so offline deletes propagate cleanly across devices instead of being resurrected.
- `clientUpdatedAt` (`string`, ISO-8601, `10..40` chars): deterministic client timestamp used for conflict display and merge ordering.
- `createdAt` (`timestamp`): server-enforced `serverTimestamp()` validated against `request.time` on create; immutable on update.
- `updatedAt` (`timestamp`): server-enforced `serverTimestamp()` validated against `request.time` on both create and update.

---

## 3. Excluded Restricted Third-Party API Data

To comply with Google Maps Platform / Places API (New) storage and retention terms:
- **Never synced to Firestore**:
  - `lat` and `lng` coordinates when `coordinatesOrigin === 'google_places_api'` (or legacy `source` containing `'google places api'`).
  - Cached third-party formatted addresses, reviews, ratings, opening hours, or photos sourced from third-party APIs.
- **Permitted & preserved in Firestore**:
  - User-owned coordinates with an explicit allowed `coordinatesOrigin` (`user_manual`, `osm_pin`, `url_extract`, `takeout_import`, `mymaps_import`, `demo_seed`), enforced both in `sanitizePlaceForCloudSync()` and in `firestore.rules`.
  - Durable, ToS-exempt `googlePlaceId` and official `googleReference` (`placeId`, `googleMapsUri`, `linkedAt`, `verifiedVia`).
  - All user-entered notes, custom prices, booking provider links, collections, trips, expenses, visa logs, and preferences.

---

## 4. Field Size & Spark Quota Safeguards

- All string fields enforce explicit maximum lengths (e.g., `name <= 200`, `notes <= 10,000`, `address <= 400`, `website <= 1,000`).
- All arrays enforce explicit item caps (`providerLinks <= 30`, `photoUrls <= 20`, `tags <= 30`, `collectionIds <= 50`, `stays <= 60`, `items <= 100`).
- All client queries filter by `where('ownerId', '==', uid)` and bound reads with `limit(5000)`.
- Initial migrations and multi-record edits use chunked `writeBatch` commits (`<= 350` ops/batch) to minimise Spark free-tier write usage.
