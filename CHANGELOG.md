# Changelog

All notable changes to NomadHQ are documented in this file.

## Unreleased — Been List, Contacts & Trip Planning

### Added
- **Places you've been (Explore → Been)**: countries and cities with flags, plus a "want to go" list of saved countries. Stays on real trips are added once they start. Country pages have an **I've been here** button.
- **Contacts (Saved → Contacts)**: who you met, where, their nationality and where they live now, with flags. Country pages list the people you know there.
- **Import from World Explorer**: reads its backup file for visited and wanted countries, contacts and reusable packing lists. Photos and birthdays are not imported. Existing records are kept, and importing twice adds nothing.
- **Visa length warnings (`visaLength.ts`)**: trips warn when a stay is longer than the visa-free days on record. Arrival and departure days both count, back-to-back stays count as one visit, and logged stays count towards rolling and yearly limits. The MCP trip tools show the same warnings.
- **Plan a stay**: from a city, its map or a country page, add dates to a new or existing trip, with visa warnings and an estimated stay cost first.
- **Packing lists and document expiry reminders (Trips)**. Reminders hold a date only and also show on Home.
- **Measured monthly averages (`climateService.ts`)**: temperature and rain over the last five full years on each city's Weather tab, from Open-Meteo. Cached in `localStorage` only.
- **Bank import (Trips → Budget)**: choose payments from a Monzo, Revolut or Wise CSV to add as expenses. The file is read on the device and not kept.
- **UK government travel advice links** on country pages.
- **Cleaning fee, taxes and deposit** in the place editor, and an estimated total for any number of nights in Compare Places.

The been list, contacts, reminders and packing lists stay on the device and in JSON backups. They are **not** in Cloud Sync, so `firestore.rules` is unchanged. Older data loads with empty lists, and restoring an older backup keeps the current ones.

### Changed
- New trips and stops start with upcoming dates instead of fixed 2026 ones.
- New dependency: `country-flag-icons` (MIT). Flags are bundled, so they work offline and on Windows.

### Fixed
- **Sorting saved places by price** compared raw numbers. It now compares monthly cost in one currency.

## Unreleased — Live Weather & Air Quality

### Fixed
- **Country visa stay showed as unknown** when another city in the country had it recorded.
- **Beaches, sights, bars and activities were missing from the map's nearby list (`InteractiveMap.tsx`)**. Its category filters now match the places on the map, including hotels and hostels, and only places to stay are labelled by price.

### Added
- **Place search on the City map (`CityPlaceSearch.tsx`, `placeSearchService.ts`)**: find a hotel, café, gym or sight in OpenStreetMap and save it with its category and pin in one tap, with **Edit** and **Undo**. The same search finds a pin for places saved without one. No API key.
- **City map on each city's profile (`CityMapPanel.tsx`, `cityMap.ts`)**: your saved places on one map, with hotels, hostels and other stays ranked by walking distance to them. Mark each place as daily, weekly, once or not counted. Places without a pin are listed as not counted. The choice is saved as an optional `visitFrequency` on saved places, included in backups and Cloud Sync. **Deploy the updated `firestore.rules` before using it with Cloud Sync**: until then, batches containing a changed place are refused.
- **Compare Weather (`WeatherComparePanel.tsx`)**: opens from Explore and Saved. Compares up to 6 cities side by side with current conditions, European AQI and a 7-day forecast, sortable by warmest, lowest rain or cleanest air, in °C or °F.
- **Redesigned countries in Explore (`CountriesPanel.tsx`)**: your own countries come first, and each card shows its lowest living cost, visa-free stay and season for a chosen month, with region filters and sorting. Country pages have a summary header, weather on each city's card and practical details alongside. The list keeps its filters and position when you go back.
- **Weather and exchange rate on country pages (`CountryPlanning.tsx`)**: current weather and AQI for each city, a 7-day comparison of that country's cities, and a two-way currency converter using the planner's rates. Demo and manual rates are labelled, and countries whose own currency is unsupported say so.
- **Map locations for your own cities (`CityLocationPicker.tsx`, `geocodingService.ts`)**: search by name or place a pin when adding a city, or later with **Set map location**, so it gets weather too. You always confirm the match. Choosing a search result also fills in the time zone of a new city.
- **Weather on destination cards and profiles (`WeatherDisplay.tsx`)**: a temperature pill in Explore → Discover and Saved, and a live forecast card in the destination profile, separate from the historical climate notes.
- **Open-Meteo service (`weatherService.ts`, `useWeather.ts`)**: no API key. Many cities share one request per endpoint. Results are cached for 30 minutes in `localStorage` only, outside backups and Cloud Sync, and cleared by **Delete All Local Data**. Offline, saved readings show their age for up to 24 hours.

## Unreleased — Google Calendar, Live Exchange Rates & Redesign

### Added
- **Calendar (`CalendarView.tsx`, `PushTripToCalendarModal.tsx`, `googleCalendarService.ts`)**: month and agenda views of trips, `.ics` export, and an optional Google Calendar connection (`calendar.events` scope) that lists, adds and deletes events. The access token stays in memory. Fetched events are cached in `localStorage` only, and cleared on disconnect or **Delete All Local Data**.
- **Live exchange rates (`exchangeRatesService.ts`)**: refreshed at most daily from the public `fawazahmed0/currency-api` files on jsDelivr, falling back to Cloudflare Pages. Manual rates are never overwritten. Live rates are not labelled as live in the cloud, because `firestore.rules` accepts only demonstration and manual modes.

### Changed
- **Warm editorial design** (`index.css`, all views), including the country pages and research inbox.

### Fixed
- **An empty cloud database could clear a device (`NomadContext.tsx`)**: with sync on, a missing cloud profile was read as every record having been deleted. Sync now pauses and leaves the device unchanged.
- **The Firestore database ID was missing from `firebase-applet-config.json`**: the app would have used the `(default)` database instead of the one holding existing synced data. It has been restored.
- **Changing the city on an existing record did not sync (`firestoreSyncService.ts`)**: `destinationId` was dropped from every update.
- **Refreshed exchange rates were not always queued for Cloud Sync.**

## Unreleased — Country Pages & Research Inbox

### Added
- **Research inbox (`ResearchPanel.tsx`, `research.ts`)**: save links and ideas under **Explore → Inbox**, from Quick Save or a phone share, then sort them into a country or city. Items also appear on those pages. Linked pages are never fetched. Adds `NomadAppState.researchItems` (older data and backups load with an empty inbox) and a `researchItems` cloud collection. **Publish `firestore.rules` before running this version with Cloud Sync on**, or sync stops with an error until you do; local data is kept.
- **MCP tools**: `list_research` and `save_research`.
- **Country pages in Explore (`CountriesPanel.tsx`, `countries.ts`)**: every country has a page with notes, visa details, its cities and the places saved there. Cities, islands and areas can be added without a trip, and removed again if no trip or lifestyle plan uses them. Country notes and saves reuse `destinationMeta` with a `country-…` ID, so there is no schema or rules change.
- **MCP tools**: `get_country` and `add_destination`.

### Fixed
- **More than 250 synced records of one type (`firestoreSyncService.ts`)**: the extra records disappeared from the device. The limit is now 5,000.
- **Edits made after enabling Cloud Sync were not uploaded (`NomadContext.tsx`)**: the outbox was read before the edit was added to it, then cleared, while the app showed "Cloud Synced". Edits are now queued immediately and uploaded one batch at a time.

## Unreleased — AI Assistant Connection (MCP)

### Added
- **MCP server (`mcp/`, `server/`, `AiAssistantConnection.tsx`, `docs/MCP.md`)**: AI apps on the same computer can read and edit the synced planner, with undo. Opt-in under **Profile**. No new database collections: a researched correction to a built-in destination is saved in `customDestinations` under the same ID and replaces the built-in entry (`resolveDestinations.ts`).

### Fixed
- **Cloud Sync could not be turned on (`cloudSyncEngine.ts`)**: `stripUndefinedDeep` damaged Firestore server timestamps, so the security rules refused the first upload.
- **Detailed saved places were refused (`firestore.rules`)**: validating them exceeded Firestore's limit of 1,000 expressions per request. The same limits are now checked with fewer expressions. **These rules must be deployed to take effect.**

## Unreleased — Optional Cross-Device Cloud Synchronisation (Firebase Spark Plan)

### Added
- **Optional Firebase Authentication (Google Sign-In) & Cloud Firestore Sync (`src/services/firebase.ts`, `src/services/firestoreSyncService.ts`, `src/utils/cloudSyncEngine.ts`)**: Added opt-in cross-device record-level synchronisation on the free Firebase Spark plan (no billing or paid services required) using named Firestore database `ai-studio-nomadhq-9de1b45b-868d-4b2b-9ef5-c29d0a3a9a68` with multi-tab IndexedDB offline persistence (`persistentLocalCache`).
- **Local-First Mode & JSON Backups Preserved (`src/context/NomadContext.tsx`, `src/services/storageAdapter.ts`)**: Account-free local-only mode remains the default. Local resets (`Reset to UK Demo Data`, `Delete All Local Data`) automatically pause cloud sync first to prevent accidental cloud overwrites, and restoring a JSON backup while synced opens the Migration Preview safely.
- **Interactive Cloud Migration Preview & Conflict Resolution (`CloudMigrationPreviewModal.tsx`, `CloudSyncSettingsCard.tsx`)**: Added Cloud Sync settings under **Profile** showing sync status, last successful sync timestamp, offline pending queue, error notices, and inline conflict resolution (`Keep this device`, `Keep cloud version`, `Keep both`). Initial sign-in displays a Migration Preview with demo-seed exclusion, duplicate detection/non-destructive merging, and restricted third-party API exclusion transparency.
- **Per-User Firestore Security Rules & Defence-in-Depth (`firestore.rules`, `firebase-blueprint.json`, `security_spec.md`, `eslint.config.js`, `firestore.rules.test.ts`)**: Deployed hardened per-user Firestore rules enforcing `email_verified == true`, strict owner-only isolation across all 9 subcollections, immutable `ownerId`/`createdAt`, server-enforced `request.time` timestamps, bounded strings/lists, relational trip-to-expense integrity, and database-level rejection of restricted Google Places API coordinates.
- **Documentation & Automated Tests (`AGENTS.md`, `ARCHITECTURE.md`, `DATABASE_SCHEMA.md`, `SECURITY.md`, `ROADMAP.md`, `src/utils/cloudSyncEngine.test.ts`)**: Updated project documentation and added unit/integration tests covering compliance sanitisation, migration preview, duplicate merging, offline editing, tombstones, conflict resolution, and two-device state convergence.

## Unreleased — Google Maps Integration Audit & Hardening

### Compliance & Data Separation
- **Google Places API Storage & Retention Compliance (`server.ts`, `googlePlacesClient.ts`, `GoogleMapsHubPanel.tsx`, `QuickSaveModal.tsx`)**: Removed `location` from Places API (New) `X-Goog-FieldMask` headers and stopped persisting Google Places `formattedAddress` or coordinates in `localStorage`. Saving a Google Places Search result now persists only the durable ToS-exempt `googlePlaceId`, official Google Maps URL, and user-editable metadata while keeping user-owned notes, addresses, and OpenStreetMap pins strictly separated (`googleReference`, `coordinatesOrigin`).
- **Leaflet / OpenStreetMap Map Compatibility (`googleMapsIntegration.ts`, `InteractiveMap.tsx`, `SavedView.tsx`, `PlaceEditorModal.tsx`, `storageAdapter.ts`)**: Added `canPlotPlaceOnOpenStreetMap()` gating across map rendering, walking-distance calculations, comparison views, and KML/CSV/GeoJSON exports so Google Places API coordinates are never plotted on OpenStreetMap tiles. `migrateAppState` preserves all existing local storage records while safely flagging any legacy `Google Places API (New)` records.
- **Required Google Attribution (`GooglePlacesSearchPanel.tsx`)**: Added theme-aware **Powered by Google** attribution bars inside both the Autocomplete suggestion dropdown and beneath Text Search results, alongside links to the Google Maps End User Terms and Google Privacy Policy.

### Security, Proxy Guardrails & Cost Controls
- **API Proxy Authentication, Rate Limits & Daily Budget (`src/utils/proxyGuard.ts`, `server.ts`, `.env.example`)**: Added `X-NomadHQ-Client: web` header enforcement, same-origin `Origin` verification, optional `API_PROXY_TOKEN` Bearer support, per-IP sliding-window rate limits, server-wide UTC daily Google Places cap (`GOOGLE_PLACES_DAILY_LIMIT`, default `250`), `Cache-Control: no-store`, 10-second upstream timeouts, sanitised upstream errors, and IPv6 loopback/private SSRF host blocking (`::1`, `fe80:`, `fc/fd`, `::ffff:`). Local rate limits (`rateLimited: true`) are cleanly separated from upstream Google Cloud quota exhaustion.

### Round-Trip Accuracy, Deduplication & Mobile Share Polish
- **Intra-Batch Deduplication & Multi-Collection Round-Trips (`googleMapsIntegration.ts`, `GoogleMapsHubPanel.tsx`)**: Multi-file Takeout `.zip` imports now merge duplicate entries across JSON and CSV files (combining collections and notes while marking duplicate rows as `Skip`). CSV and KML exports/imports preserve all multi-collection memberships, `neighbourhood`, and `primary_url` / `google_maps_url` links, and neutralise spreadsheet formula injection on text cells while keeping negative coordinates numeric.
- **PWA Web Share Target & Fallback Hardening (`App.tsx`, `QuickSaveModal.tsx`, `googleMapsIntegration.ts`)**: Elevated Quick Save modal layering above onboarding on incoming shares, handled empty `/share-target` visits cleanly via manual paste-link fallback, added length/scheme hardening, and surfaced explicit guidance for short `maps.app.goo.gl` links.
- **Documentation & Regression Tests (`KNOWN_ISSUES.md`, `INTEGRATIONS.md`, `src/utils/googleMapsIntegration.test.ts`)**: Created `KNOWN_ISSUES.md`, updated `INTEGRATIONS.md`, and added unit/regression tests covering proxy guardrails, OpenStreetMap compliance gating, legacy storage migration, intra-batch ZIP deduplication, multi-collection CSV/KML round-trips, CSV formula neutralisation, and Share Target edge cases.

## Unreleased — Extended Google Maps Integration

### Added
- **Dedicated Google Takeout Saved-List Importer (`GoogleMapsHubPanel`, `googleMapsIntegration.ts`)**: Parses Google Takeout `.zip` archives, `Saved Places.json`, and saved-list `.csv` files (`Favourite places.csv`, `Want to go.csv`, custom lists) locally in the browser while preserving original URLs, personal notes/comments, and list names as collections, and treating Takeout's `[0, 0]` empty-coordinate placeholder honestly as unpinned.
- **Interactive Import Preview, Category Suggestions, Collection Mapping & Duplicate Detection**: Preview every imported Takeout or My Maps item with editable category suggestions, per-list/folder collection mapping (existing or auto-created collections), and duplicate detection with per-row actions (`Import as new`, `Merge link/list into existing`, or `Skip`).
- **Open in Google Maps Buttons (`SavedView`, `InteractiveMap`, `PlaceEditorModal`, `accommodationProviders.ts`)**: Consistent official Google Maps links (`https://www.google.com/maps/search/?api=1&...`) using `query_place_id` only when a verified `googlePlaceId` exists.
- **Google Maps Shortlist Export (Up to 20 Valid Place IDs)**: Strict 20-Place-ID cap with honest reporting of skipped places lacking verified Place IDs and truncated extras, generating official multi-stop Google Maps route URLs (`origin_place_id` / `destination_place_id` / `waypoint_place_ids`), copyable Markdown/links, and shortlist CSV export.
- **PWA Web Share Target + Manual Paste-Link Fallback (`vite.config.ts`, `App.tsx`, `QuickSaveModal.tsx`)**: Added `share_target` (`/share-target`) to the Web App Manifest so installed PWAs on compatible devices pre-populate Quick Save directly from shared Google Maps / booking links (including URLs embedded in Android share text), alongside an explicit manual paste-link fallback for unsupported browsers.
- **Improved Google My Maps KML, KMZ & CSV Import / Export**: Preserves `<Folder>` layers as collections on import and export, extracts `<ExtendedData>` links/categories/Place IDs, handles RFC-4180 multi-line quoted CSVs and My Maps `WKT` points, and honestly reports unpinned places omitted from KML.
- **Optional Google Places API (New) Search & Autocomplete (`server.ts`, `googlePlacesClient.ts`, `GooglePlacesSearchPanel.tsx`)**: Server-side proxy routes (`/api/places/autocomplete`, `/api/places/search`, `/api/places/details/:placeId`) using Places API (New) with session tokens, Pro-tier field masks, rate-limit/quota handling, and a graceful unconfigured fallback.
- **Documentation & Regression Tests (`INTEGRATIONS.md`, `src/utils/googleMapsIntegration.test.ts`)**: Documented all Google Maps workflows, compliance rules, and a separate architectural plan for an optional Google Data Portability API integration, backed by automated `node:test` regression tests.

## Unreleased — Task 1: Core Data Integrity & Saved Place UX

### Fixed
- **Place Editor State Hydration (`PlaceEditorModal`, `SavedView`)**: Re-hydrates all form fields whenever the modal opens or switches between existing places and manual creation, keys the modal by place ID, preserves all existing metadata (`id`, `createdAt`, `isDemonstration`, `providerLinks`, `datePrices`, `photoUrls`, `googlePlaceId`, `website`), and closes cleanly with `Escape`.
- **Quick Save Context Sync (`QuickSaveModal`)**: Synchronises `defaultCity`, `defaultCountry`, currency, and default collection every time Quick Save opens from any destination profile, resets transient extraction/error state, and closes cleanly with `Escape`.
- **Honest Place Coordinates (`QuickSaveModal`, `PlaceEditorModal`, `SavedView`, `InteractiveMap`)**: Removed synthetic random coordinate jitter around city centres when latitude/longitude are omitted. Unlocated places now remain honestly unpinned (`lat: undefined, lng: undefined`), display an explicit `Unpinned` semantic label with a one-click `Pin location` action, and show `Unknown — pin location` rather than guessed walking times in comparison views.
- **Profile Form Sync (`ProfileView`)**: Synchronises local draft form state whenever preferences change from **Restore JSON Backup**, **Reset to UK Demo Data**, or **Delete All Local Data**.

### Added
- **Interactive Map Pin Picker (`PinPickerMap`)**: Added a click-to-pin OpenStreetMap Leaflet picker inside `PlaceEditorModal` with coordinate readout and a **Clear pin** button.
- **One-Click Duplicate Link Attachment (`QuickSaveModal`, `attachProviderLinkToPlace`)**: When Quick Save detects a duplicate saved place, users can attach the new provider URL directly to the existing record without creating duplicates.
- **Backwards-Compatible Storage Migration (`migrateAppState` in `storageAdapter.ts`)**: Pure migration helper that preserves existing record IDs and explicit empty arrays (`[]`) across load and JSON backup restore, and rejects malformed backup payloads cleanly.
- **Regression Tests (`src/utils/storage.test.ts`)**: Added `node:test` coverage for state migrations, backup round-trips, invalid backup rejection, coordinate validation (including `0,0`), and duplicate provider link attachment.

### Remaining Planned Backlog (Upcoming Vertical Slices)
- **Task 2**: Normalised monthly-equivalent price sorting across currencies/frequencies; accommodation fee/deposit/cancellation editor fields; Trip & Lifestyle Plan CRUD editing (delete stops/bookings/checklist items, edit accommodation/coworking/gym/daily routine links).
- **Task 3**: Dynamic year selector for the seasonal calendar and Trip → Seasonal Calendar integration.
- **Task 4**: Explicit privacy opt-in notice before sending optional profile summaries to Gemini AI Research, plus modal focus trapping and ARIA polish.
