# NomadHQ Security Model

## 1. Local-First Privacy by Default

- NomadHQ runs fully **account-free and offline** by default. Zero user records leave the device unless the user explicitly signs in with Google and confirms the **Cloud Sync Migration Preview**.
- Passport numbers, payment details, and government IDs are never requested or stored.
- Sensitive local data can be exported as a portable JSON backup or cleared locally at any time; clearing or resetting local data automatically pauses cloud sync first so cloud backups are not wiped accidentally.

## 2. Firebase Authentication & Per-User Firestore Security Rules

Cloud Firestore access is governed by `firestore.rules` (validated with `@firebase/eslint-plugin-security-rules` and tested via `firestore.rules.test.ts` against the 12 adversarial payloads in `security_spec.md`):

1. **Default-Deny Catch-All**: `match /{document=**} { allow read, write: if false; }` is the first rule block.
2. **Verified Identity Enforcement**: Every read and write requires `request.auth != null`, `request.auth.token.email_verified == true`, and `request.auth.uid == userId`.
3. **Zero Cross-User Access / PII Isolation**: No user can read, list, create, update, or delete any document outside `/users/{request.auth.uid}/...`. Root `/users` forbids `list`. Email addresses and phone numbers are not duplicated into Firestore documents.
4. **Master Gate & Relational Integrity**: Every subcollection read/write verifies ownership of the parent `/users/{userId}` profile document (`hasUserProfile` / `hasUserProfileAfter`). Creating an expense additionally requires its referenced parent `/users/{userId}/trips/{tripId}` to exist (`hasTripAfter`).
5. **Anti-Update-Gap Schema Blueprints**: Every `create` and `update` calls a dedicated `isValid*()` helper enforcing required keys (`hasAll`), strict key allowlists (`hasOnly`), field types, numeric ranges, bounded map key counts, and explicit `.size()` caps on every string and list.
6. **Action-Based Updates & Immutable Fields**: Every `allow update` uses `incoming().diff(existing()).affectedKeys().hasOnly(...)` and asserts `incoming().ownerId == existing().ownerId`, `incoming().id == existing().id`, and `incoming().createdAt == existing().createdAt`.
7. **Server-Enforced Timestamps**: `createdAt == request.time` on `create` and `updatedAt == request.time` on both `create` and `update`.
8. **Secure List Queries**: Every `allow list` enforces `resource.data.ownerId == request.auth.uid` so security is never delegated to client-side query filters.
9. **Database-Level Third-Party API Compliance Gate**: `isValidSavedPlace()` rejects any document attempting to persist `lat`/`lng` without an explicit allowed non-Google-Places `coordinatesOrigin`, blocking restricted Google Places API coordinates even if a client were bypassed.

## 3. Express API Proxy Protections (`server.ts`, `src/utils/proxyGuard.ts`)

- All optional external API keys (`GOOGLE_MAPS_API_KEY`, `GEMINI_API_KEY`, `API_PROXY_TOKEN`) stay strictly server-side in environment variables and are never bundled into browser assets.
- Protected `/api/*` endpoints enforce:
  - `X-NomadHQ-Client: web` header validation and same-origin `Origin` checks (plus optional `Bearer` token when `API_PROXY_TOKEN` is configured).
  - Per-IP sliding-window rate limits and server-wide UTC daily Google Places request budgets (`GOOGLE_PLACES_DAILY_LIMIT`).
  - SSRF protection on `/api/extract-link` blocking loopback, private IPv4, link-local, and IPv6 (`::1`, `fe80:`, `fc/fd`, `::ffff:`) destinations.
  - `Cache-Control: no-store` headers, 10-second upstream timeouts, and sanitised error responses.

## 4. Known Security Review Recommendations

- Connecting an AI assistant (see [docs/MCP.md](docs/MCP.md)) stores a Firebase refresh token in `~/.nomadhq/mcp-credentials.json` (mode `600`). `/api/mcp/connection` accepts requests only from a browser on the same computer and never returns the token.
- Before sharing NomadHQ broadly in production, the app owner should independently review `firestore.rules`, configure Firebase App Check if desired, and restrict the Firebase Web API key HTTP referrers in Google Cloud Console to authorised production domains.
