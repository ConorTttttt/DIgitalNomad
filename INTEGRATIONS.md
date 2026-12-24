# NomadHQ Integrations Guide

NomadHQ is **local-first by default**. All core travel research, saved places, collections, lifestyle plans, budgets, and trips are stored locally in the user's browser and work without any cloud account or API keys.

External integrations are strictly optional, transparent, and compliant with each provider's Terms of Service.

---

## 1. Google Maps Integration (Implemented)

NomadHQ integrates with Google Maps through seven compliant, user-controlled workflows while preserving original links, personal notes, and collection membership.

### Core Data Integrity & Compliance Guarantees
- **Never invents coordinates or Place IDs**: Unlocated places remain honestly unpinned (`lat: undefined, lng: undefined`) and places without a verified `googlePlaceId` leave that field empty.
- **Strict separation of user-owned data and Google-sourced content**: Each `SavedPlace` tracks coordinate provenance (`coordinatesOrigin`) and stores any Google Maps reference separately in `googleReference` alongside `googlePlaceId`. Linking a Google Place ID to an existing saved place never overwrites user-owned notes, addresses, or OpenStreetMap pins.
- **Google Places API storage, retention, and non-Google map compliance**: In accordance with Google Maps Platform Terms of Service §3.2.3(a)–(b) and the Maps Service Specific Terms:
  - Places API (New) proxy endpoints never request or return `location` coordinates (`X-Goog-FieldMask` omits `location`) and never permanently cache `formattedAddress` or other non-ID Places Content in `localStorage`.
  - Only the durable, ToS-exempt **Google Place ID** (`googlePlaceId`), official Google Maps link (`googleMapsUri`), and user-editable metadata are persisted.
  - NomadHQ's Leaflet / OpenStreetMap map (`InteractiveMap`) and GeoJSON/KML/CSV coordinate exports strictly enforce `canPlotPlaceOnOpenStreetMap(place)` so Google Places API-sourced coordinates are never plotted on OpenStreetMap tiles (including legacy records migrated via `migrateAppState`).
- **No unsupported two-way Google Maps synchronisation**: Google does not provide a public API for live bidirectional syncing of personal Google Maps Saved Lists or Google My Maps. NomadHQ therefore uses portable file imports/exports, official Google Maps URLs, and optional Places API (New) lookups instead.
- **No server-side scraping or arbitrary URL fetching**: Link extraction inspects publicly visible URL structures locally/safely and blocks IPv4 and IPv6 private/loopback ranges (`::1`, `fe80:`, `fc/fd`, `::ffff:`).

### 1.1 Dedicated Google Takeout Saved-List Importer
Located in **Saved → Google Maps & Import**:
- Accepts **Google Takeout `.zip` archives**, **`Saved Places.json`** (GeoJSON FeatureCollection), and **saved-list `.csv` files** (such as `Favourite places.csv`, `Want to go.csv`, or custom list CSVs).
- Parses everything **locally in the browser** using `JSZip` and an RFC-4180 multi-line CSV parser.
- Preserves original `Google Maps URL` / `URL` values as provider links, preserves personal `Note` and `Comment` text, and maps each list filename to a suggested collection.
- **Intra-batch deduplication**: When a `.zip` archive lists the same place in multiple files (for example, both `Saved Places.json` and `Favourite places.csv`), NomadHQ merges collection memberships, notes, Place IDs, and coordinates onto the primary preview row and flags the duplicate row as `Skip` (`Duplicate in archive — merged`).
- Treats Google Takeout's `[0, 0]` empty-coordinate placeholder honestly as **Unpinned** rather than placing markers at Null Island.

### 1.2 Import Preview, Category Suggestions, Collection Mapping & Duplicate Detection
Before writing any record to local storage, every Takeout or My Maps import opens an interactive preview:
- **Category suggestions**: Suggests a `PlaceCategory` from keywords, folder/list names, or explicit category fields (editable per item).
- **Multi-collection mapping**: Maps every detected Takeout list, CSV semicolon-separated collection list, or KML `<Folder>` / `<ExtendedData>` collection to existing or newly created NomadHQ collections without losing multi-collection membership.
- **Duplicate detection**: Detects potential duplicates against existing saved places (by verified `googlePlaceId`, identical saved URL, matching place name + city, or close coordinate proximity `< 50m`) as well as intra-batch duplicates within Takeout `.zip` archives.
- **Non-destructive duplicate choices**: Users can **Import as new**, **Merge link/list into existing** (attaching the URL, collection membership, and verified Place ID to the existing record without overwriting personal notes or pins), or **Skip**.

### 1.3 Open in Google Maps Button
Available on every saved place card, inside the Interactive Map toolbar, and inside the Place Editor modal:
- Builds official [Google Maps URLs](https://developers.google.com/maps/documentation/urls/get-started?utm_campaign=gmp_mcp_codeassist_v1_aistudio) (`https://www.google.com/maps/search/?api=1&...`).
- Includes `query_place_id` **only** when the place has a validated `googlePlaceId`.
- Falls back to user/imported `lat,lng` when pinned on OpenStreetMap, or `name, city, country` when unpinned.

### 1.4 Google Maps Shortlist Export (Up to 20 Valid Place IDs)
Located in **Saved → Google Maps & Import**:
- Filters selected places to strictly validated `googlePlaceId` values and enforces a hard cap of **20 valid Place IDs** (`MAX_GOOGLE_MAPS_SHORTLIST_PLACE_IDS = 20`).
- Honestly reports how many places were skipped due to missing Place IDs and whether extra verified places were truncated by the 20-place cap.
- Exports:
  - Official multi-stop Google Maps Directions URL(s) (`https://www.google.com/maps/dir/?api=1&origin_place_id=...&destination_place_id=...&waypoint_place_ids=...`, automatically split into compliant batches of up to 10 stops per route URL).
  - Copyable Markdown shortlist with verified Google Maps URLs and Place IDs.
  - Shortlist CSV containing strictly the included verified places (with CSV formula-injection neutralisation on text fields).

### 1.5 PWA Web Share Target + Manual Paste-Link Fallback
- Configured in `vite.config.ts` via `manifest.share_target` (`action: '/share-target'`, `method: 'GET'`, `params: { title, text, url }`).
- When installed as a PWA on compatible devices (such as Android Chrome, Edge, or supported desktop PWAs), sharing a place from Google Maps or a booking app into **NomadHQ** opens **Quick Save** above onboarding pre-populated with the extracted URL (including URLs embedded inside Android's `text` share string), title, notes, coordinates, and Place ID if present, then cleans the browser URL bar.
- Empty `/share-target` visits cleanly open Quick Save in manual paste-link fallback mode, unsafe URL schemes (`javascript:`, `data:`) are rejected, and short `maps.app.goo.gl` links display an inline explanation rather than guessing coordinates.
- On browsers that do not yet support Web Share Target (including iOS Safari), NomadHQ provides a clear compatibility note and one-click **Manual Paste-Link Fallback** in Quick Save and the Google Maps hub.

### 1.6 Improved Google My Maps KML, KMZ & CSV Import / Export
- **Import**: Parses `.kml`, `.kmz` (ZIP containing `.kml`), `.csv` (including Google My Maps `WKT` `POINT (lng lat)` geometry, `primary_url` / `google_maps_url` fallback, `neighbourhood`, multi-collection lists, and multi-line quoted notes), and `.geojson`. Preserves `<Folder><name>` hierarchy and `<ExtendedData>` (`primary_url`, `category`, `notes`, `collections`, `neighbourhood`, `google_place_id`) while safely stripping HTML markup.
- **Export**:
  - **KML (Folders)**: Groups OpenStreetMap-plottable pinned places into `<Folder>` layers by collection name with `<ExtendedData>` metadata, notes, links, neighbourhood, multi-collection membership, and verified Place IDs. Honestly reports how many unpinned or Place-ID-only places were omitted.
  - **CSV (Full)**: Exports both pinned and unpinned places with links, notes, multi-collection lists, neighbourhood, Google Maps URLs, and verified Place IDs (omitting restricted Google Places API coordinates and neutralising spreadsheet formula prefixes on text cells while keeping negative latitude/longitude values numeric).
  - **GeoJSON**: Exports OpenStreetMap-plottable pinned places as standard GeoJSON FeatureCollection.

### 1.7 Optional Google Places API (New) Search & Autocomplete
When authorised server-side API credentials are configured, NomadHQ enables live **Places API (New)** search and autocomplete in **Saved → Google Maps & Import** and inside **Quick Save**:
- **Server-side proxy routes (`server.ts`)**:
  - `POST /api/places/autocomplete` → `https://places.googleapis.com/v1/places:autocomplete` (debounced `>= 300ms`, reuses `sessionToken`, halts on `429`/`403`/`400` without automatic retry loops; per-IP limit `24 req/min`).
  - `POST /api/places/search` → `https://places.googleapis.com/v1/places:searchText` (capped at `pageSize <= 8`; per-IP limit `12 req/min`).
  - `GET /api/places/details/:placeId` → `https://places.googleapis.com/v1/places/{placeId}` (completes the autocomplete session using the same `sessionToken`; per-IP limit `12 req/min`).
- **Proxy authentication, rate limits & cost controls (`src/utils/proxyGuard.ts`)**:
  - Requires `X-NomadHQ-Client: web` header and verifies same-origin `Origin` against `Host` / `X-Forwarded-Host` / `APP_URL`.
  - Supports optional `API_PROXY_TOKEN` (`Authorization: Bearer <token>`) for locked-down server deployments.
  - Enforces per-IP sliding-window rate limits and a server-wide UTC daily Google Places request cap (`GOOGLE_PLACES_DAILY_LIMIT`, default `250`). Local rate-limit/budget `429` responses return `{ rateLimited: true }` so they are clearly distinguished from upstream Google Cloud quota exhaustion.
  - Sets `Cache-Control: no-store` on all proxy responses, applies a 10-second upstream timeout (`AbortSignal.timeout(10_000)`), and sanitises upstream error payloads.
- **Cost & SKU discipline**: Uses minimal Pro-tier `X-Goog-FieldMask` headers (`id,displayName,formattedAddress,addressComponents,types,primaryType,googleMapsUri` — omitting `location` and Enterprise fields).
- **Required Google attribution**: Displays prominent, theme-aware **"Powered by Google"** attribution directly inside the Autocomplete dropdown and beneath Text Search results, alongside links to the [Google Maps End User Terms](https://maps.google.com/help/terms_maps/?utm_campaign=gmp_mcp_codeassist_v1_aistudio) and [Google Privacy Policy](https://policies.google.com/privacy?utm_campaign=gmp_mcp_codeassist_v1_aistudio).
- **Security & API key restrictions**:
  - Set `GOOGLE_MAPS_API_KEY` (server-side environment variable / secret; `VITE_GOOGLE_MAPS_API_KEY` is also accepted by the server proxy). Keys are never hardcoded into source files.
  - Restrict production keys in Google Cloud Console to **Places API (New)** and your server IP / allowed HTTP referrers: [Restricting an API Key](https://docs.cloud.google.com/api-keys/docs/add-restrictions-api-keys?utm_campaign=gmp_mcp_codeassist_v1_aistudio).
- **Graceful unconfigured state**: When no key is configured, `/api/health` reports `googleMapsConfigured: false` and the UI clearly displays an unconfigured state with manual paste-link fallback.
- **Terms of Service & Compliance**:
  - Subject to the [Google Maps Platform Terms of Service](https://cloud.google.com/maps-platform/terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio), [Maps Service Specific Terms](https://cloud.google.com/maps-platform/terms/maps-service-terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio), and regional terms such as the [EEA Maps Service Terms](https://cloud.google.com/terms/maps-platform/eea/maps-service-terms?utm_campaign=gmp_mcp_codeassist_v1_aistudio) where applicable.
  - Only durable Place IDs (`googlePlaceId`) are stored persistently; bulk scraping or using Google Maps Platform data to train ML/AI models is prohibited.

---

## 2. Planned Separately: Optional Google Data Portability API Integration

Because Google does not offer a real-time two-way personal Saved Lists API for Google Maps, an optional **one-way, user-initiated import** via the official [Google Data Portability API](https://developers.google.com/data-portability) can be added as a separate future phase without violating Google Maps Terms of Service.

### Architectural Plan (Not Yet Implemented)
1. **Strict Opt-In & OAuth 2.0 Consent**:
   - Remains completely optional; local-first manual Google Takeout upload continues to work with zero OAuth account connection.
   - Uses fine-grained, time-limited OAuth 2.0 scopes requested only when the user clicks *Connect Google Data Portability* (specifically Google Maps / Saved Collections scopes approved for the OAuth client, such as `https://www.googleapis.com/auth/dataportability.maps.starred_places` and `https://www.googleapis.com/auth/dataportability.saved.collections`).
   - Requires verified Google Cloud OAuth consent screen & Data Portability API verification prior to production launch.
2. **Asynchronous Export Job Flow**:
   - **Initiate**: Server initiates `POST https://dataportability.googleapis.com/v1/portabilityArchive:initiate` with the user's short-lived access token for the requested Maps resource group.
   - **Poll status**: Server polls `GET https://dataportability.googleapis.com/v1/archiveJobs/{jobId}/state` until state transitions from `IN_PROGRESS` to `COMPLETE` (or surfaces `FAILED` / `CANCELLED` clearly).
   - **Download & local preview**: Once complete, fetch the signed archive URL(s), stream/parse the resulting `Saved/*.csv` and `Saved Places.json` into NomadHQ's existing `parseGoogleTakeoutZip` / `parseGoogleTakeoutCsv` / `parseGoogleTakeoutSavedJson` pipeline, and present the **exact same interactive Import Preview** (category suggestions, collection mapping, duplicate detection) before writing anything to local storage.
3. **Privacy, Revocation & Limitations**:
   - Tokens are short-lived and revocable at any time via `portabilityArchive:resetAuthorization` and Google Account permissions.
   - Export archives are processed ephemerally in memory and never retained on NomadHQ servers.
   - **Explicit limitations**: Data Portability exports are asynchronous snapshots (not instant two-way sync), subject to Google's per-user export frequency limits (e.g., once per 24 hours per resource group), and only cover resource groups explicitly supported by Google's Data Portability catalogue.

---

## 3. Other Existing & Planned Integrations

- **Open-Meteo weather and air quality (`src/services/weatherService.ts`)**: called directly from the browser with no key.
  - Sends only destination coordinates, rounded to two decimal places. No notes, saved places or account details. As with any web request, Open-Meteo sees the device's IP address.
  - `https://api.open-meteo.com/v1/forecast` and `https://air-quality-api.open-meteo.com/v1/air-quality`, one batched request each with a 6-second timeout. Requests run only while a view showing weather is open.
  - Cached for 30 minutes in `localStorage` (`nomadhq_weather_cache_v1`); never written to backups or Cloud Firestore.
  - Monthly averages come from `archive-api.open-meteo.com`, once a year per city, when its Weather tab is opened. Cached in `nomadhq_climate_cache_v1` under the same rules.
  - Attribution is required (CC BY 4.0) and shown in the comparison panel and destination profile. The free API is for non-commercial use; a commercial NomadHQ would need a paid Open-Meteo plan.
  - Free use is limited per IP address (10,000 calls a day, and each city in a batch may count as a call). After an HTTP 429, background refreshes pause for up to an hour; **Refresh** still tries.
- **Open-Meteo place search (`src/services/geocodingService.ts`)**: `https://geocoding-api.open-meteo.com/v1/search`, called from the browser with no key, only when **Find location** is pressed. Sends the typed city name and country code. Uses GeoNames data (CC BY 4.0, attributed beside the results); the chosen coordinates are saved with the city and may sync.
- **Photon place search (`src/services/placeSearchService.ts`)**: `https://photon.komoot.io/api/`, called from the browser with no key, only when a City map search is submitted or **Find pin** is pressed. Sends the search text (or the saved place's name) with the city's coordinates, or its name and country when it has none. As with any web request, the server sees the device's IP address. OpenStreetMap data (ODbL, attributed under the results) may be stored, so pins are saved as `osm_pin` and may sync. Komoot offers this server for very occasional searches with no availability guarantee; a public NomadHQ would need its own Photon server or a paid provider.
- **OpenStreetMap + Leaflet**: Default zero-key interactive map and click-to-pin coordinate picker (`InteractiveMap`, `PinPickerMap`).
- **Optional Gemini Planning Assistant (`/api/assistant`)**: Enabled only when `GEMINI_API_KEY` is configured on the server; never writes saved places without explicit user preview and confirmation.
- **Accommodation Providers (`src/services/accommodationProviders.ts`)**: Honest external redirect links + user-entered manual quotes for Booking.com, Hostelworld, Airbnb, and Agoda (no fabricated live availability).
