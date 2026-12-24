# NomadHQ Architecture

## 1. Architectural Overview

NomadHQ is a **local-first Progressive Web App (PWA)** built with React 19, TypeScript, Vite, Tailwind CSS, Leaflet/OpenStreetMap, an Express proxy server (`server.ts`), and **optional cross-device cloud synchronisation** backed by Firebase Authentication (Google sign-in) and Cloud Firestore on the **free Spark plan**.

```
┌─────────────────────────────────────────────────────────────────────────┐
│                          NomadHQ Web / PWA                              │
│                                                                         │
│  Views: Home · Explore · Saved · Trips · Profile (Cloud Sync Settings)  │
│                               │                                         │
│                     NomadContext (React State)                          │
│                       /                    \                            │
│                      v                      v                           │
│   localStorageAdapter (Primary)    Optional Cloud Sync Layer            │
│   • Always active & offline-ready  • Pure engine: cloudSyncEngine.ts    │
│   • Account-free default           • Firestore SDK: firestoreSyncService│
│   • JSON Backup / Restore          • IndexedDB persistentLocalCache     │
│   • Backwards-compatible migrate   • Local offline outbox & tombstones  │
│                                              │                          │
└──────────────────────────────────────────────┼──────────────────────────┘
                                               │ (Only when signed in &
                                               │  sync confirmed via preview)
                                               v
                  ┌──────────────────────────────────────────┐
                  │  Firebase Auth (Google) + Cloud Firestore │
                  │  Free Spark Plan · Named Database ID      │
                  │  Strict Per-User Security Rules           │
                  └──────────────────────────────────────────┘
```

## 2. Local-First Persistence Boundary

- **`src/services/storageAdapter.ts`**: Remains the authoritative local persistence layer (`nomadhq_local_state_v1`). Every UI mutation saves immediately to `localStorage` so the app works instantaneously offline and without any account.
- **JSON Backup & Restore**: `exportJSON()` and `importJSON()` remain preserved and independent of cloud sync. Restoring a JSON backup while cloud sync is active automatically pauses live sync and opens the Migration Preview modal rather than silently overwriting cloud records.
- **Safety Guards on Local Reset/Wipe**: `resetToDemoData()` and `clearAllLocalData()` automatically pause cloud sync before modifying local storage so local resets never wipe synced cloud data.

## 3. Optional Cross-Device Cloud Synchronisation

Cloud sync is implemented in three decoupled modules:

1. **`src/services/firebase.ts`**:
   - Initialises Firebase App, Firebase Auth (`GoogleAuthProvider`), and Cloud Firestore using the explicit provisioned `firestoreDatabaseId` from `firebase-applet-config.json`.
   - Enables multi-tab IndexedDB persistence via `initializeFirestore(..., { localCache: persistentLocalCache({ tabManager: persistentMultipleTabManager() }) }, firestoreDatabaseId)` with a safe fallback to `getFirestore`.
   - Runs a non-blocking startup `testConnection()` check and provides structured error classification (`OperationType`, `handleFirestoreError`, `formatFirestoreErrorMessage`).

2. **`src/utils/cloudSyncEngine.ts`** *(Pure, deterministic, unit-tested)*:
   - **Compliance Sanitiser (`sanitizePlaceForCloudSync`)**: Strips restricted third-party API fields (specifically `lat`/`lng`/`coordinatesOrigin` when originating from Google Places API) before any cloud write, while preserving user-owned pins (`osm_pin`, `user_manual`, `takeout_import`, `mymaps_import`, `url_extract`, `demo_seed`), personal notes, links, and durable ToS-exempt `googlePlaceId` + `googleMapsUri`.
   - **Migration Preview (`buildCloudMigrationPreview`)**: Compares local records against the remote cloud snapshot across all domains, detecting local-only uploads, cloud-only downloads, UK demonstration seed records (excludable by default), cross-ID duplicates (matched by `googlePlaceId`, `name + city`, or collection name), and differing records requiring explicit user resolution.
   - **Record-Level Merge & Conflict Resolution (`applyMigrationAndMerge`, `reconcileLiveRemoteUpdate`)**: Merges at individual record granularity rather than monolithic blobs, honours `deleted: true` tombstones to prevent deleted records from resurrecting across devices, merges detected duplicates non-destructively (combining extra links, notes, and collections), and resolves conflicts with `keep_local`, `keep_cloud`, or `keep_both` (creating a safe copy with zero data loss).

3. **`src/services/firestoreSyncService.ts`**:
   - Handles Google popup sign-in/sign-out (`signInWithPopup`, `signOut`).
   - Uses bounded, Spark-plan-friendly queries (`where('ownerId', '==', uid)`, `limit(5000)`) across 10 per-user subcollections.
   - Commits changes in chunked atomic batches (`<= 350` ops), ordering root `/users/{uid}` and parent `trips` before dependent `expenses` so server-side relational security rules always pass.
   - Subscribes via `onSnapshot(..., { includeMetadataChanges: true })` to propagate edits across devices in real time and surface `hasPendingWrites` offline queue status without ever writing inside listener callbacks.

## 4. Offline Editing & Reconnection Flow

- Offline edits are written immediately to `localStorageAdapter` AND queued in both Firestore's IndexedDB `persistentLocalCache` and NomadHQ's local sync outbox (`nomadhq_cloud_sync_meta_v1`), tracking `dirtyKeys` and `tombstones`.
- On browser `online` reconnection (or manual **Sync Now**), NomadHQ fetches the latest remote snapshot, runs `reconcileLiveRemoteUpdate()` against `dirtyKeys` so concurrent edits on another device raise an explicit conflict instead of silently clobbering data, and then flushes non-conflicting queued writes.

## 5. Server Proxy (`server.ts`)

- Serves the Vite/built frontend on port `3000` and proxies optional external APIs (`/api/places/*`, `/api/extract-link`, `/api/ai-research`) with server-side credentials, same-origin checks, `X-NomadHQ-Client` validation, sliding-window rate limits, UTC daily quota caps, and SSRF protection (`src/utils/proxyGuard.ts`).
- Cloud sync uses client-side Firebase SDK directly against per-user Firestore Security Rules — requiring zero server-side Firebase Admin SDK or paid Cloud Functions.
