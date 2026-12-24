# Known Issues & Limitations

This document tracks verified limitations, compliance boundaries, and remaining backlog items in NomadHQ as of the Google Maps integration audit.

---

## 1. Google Maps Integration Limitations & Compliance Boundaries

### 1.1 No Two-Way Google Maps List Synchronisation
- **Status**: By design (Google Maps Platform limitation).
- **Details**: Google does not expose a public API for live bidirectional synchronisation of personal Google Maps Saved Lists or Google My Maps. NomadHQ intentionally avoids brittle scraping or unsupported private endpoints, relying instead on Google Takeout import, Google My Maps KML/KMZ/CSV import/export, official Google Maps URLs, 20-Place-ID shortlist export, and optional Places API (New) lookup.
- **Planned enhancement**: One-way, user-initiated import via the official Google Data Portability API is documented separately in `INTEGRATIONS.md`.

### 1.2 OpenStreetMap vs. Google Places API Coordinate Separation
- **Status**: By design (Google Maps Platform Terms of Service §3.2.3(a)–(b)).
- **Details**: To comply with Google Maps Platform data retention and non-Google map tile restrictions, NomadHQ never stores Google Places API coordinates or `formattedAddress` permanently and never plots Google Places API-sourced coordinates on Leaflet / OpenStreetMap tiles.
- **User workflow**: Places saved from Google Places Search store their durable **Google Place ID** and official Google Maps URL (so **Open in Google Maps** and **Shortlist Export** work immediately). To display such a place on NomadHQ's local OpenStreetMap map, click **Pin location** (or **Edit Place**) and drop a manual OpenStreetMap pin. Legacy `localStorage` records previously saved from `Google Places API (New)` are automatically flagged on load so they are preserved without plotting restricted coordinates on OpenStreetMap.

### 1.3 Google Maps Short Links (`maps.app.goo.gl` / `goo.gl/maps`)
- **Status**: Known limitation.
- **Details**: Because NomadHQ does not follow arbitrary server-side redirects for privacy and SSRF safety, short Google Maps share links (`https://maps.app.goo.gl/...`) do not expose coordinates or Place IDs in the URL string itself.
- **Workaround**: Quick Save preserves the short link, title, and notes cleanly as an unpinned place. Users can either open the link directly, run **Search Google Places** inside Quick Save to attach a durable Place ID, or drop an OpenStreetMap pin manually.

### 1.4 Mobile PWA Web Share Target Browser Support
- **Status**: Platform limitation.
- **Details**: Web Share Target (`manifest.share_target` → `/share-target`) works when NomadHQ is installed as a PWA on compatible browsers (such as Android Chrome, Edge, and supported desktop PWAs). iOS Safari and Firefox Desktop do not currently support Web Share Target.
- **Workaround**: NomadHQ displays a clear browser note and one-click **Manual Paste-Link Fallback** in Quick Save and the Google Maps hub. Visiting `/share-target` with empty parameters also cleanly redirects to Quick Save in manual paste-link mode.

### 1.5 Server Proxy Access Control for Public Multi-User Hosting
- **Status**: Local-first deployment boundary.
- **Details**: NomadHQ is architected as a local-first single-user/personal application. Server proxy routes (`/api/places/*`, `/api/assistant`) enforce `X-NomadHQ-Client: web`, same-origin `Origin` verification, per-IP sliding-window rate limits, a server-wide UTC daily request cap (`GOOGLE_PLACES_DAILY_LIMIT`, default `250`), `Cache-Control: no-store`, and an optional `API_PROXY_TOKEN` bearer token.
- **Deployment guidance**: Because the browser SPA does not hold user accounts, if you deploy NomadHQ publicly for multiple untrusted users, place `/api/*` behind an authenticating reverse proxy (or enable user authentication) and configure strict Google Cloud API key restrictions and billing alerts.

### 1.6 Weather Icons at Night
- **Status**: Known limitation.
- **Details**: Clear skies use the sun icon at any hour, because day/night is not requested from Open-Meteo.

---

## 2. Build Tooling & Dependency Advisories

### 2.1 Transitive Build-Time Advisories in `vite-plugin-pwa`
- **Status**: Upstream build-time dependency note (`bun audit`).
- **Details**: `vite-plugin-pwa@1.2.0` pulls in `workbox-build` → `glob@11.1.0` / `minimatch@10.2.6` and `5.1.9`, which currently carry 3 moderate ReDoS advisories during static build-time globbing only. None of these packages run inside the browser bundle or Express production server (`0` runtime vulnerabilities). Monitor `vite-plugin-pwa` / `workbox-build` releases and upgrade when upstream bumps `glob` and `minimatch`.

### 2.2 `npm start` Fails
- **Status**: Open.
- **Details**: `node server.ts` stops with `ERR_UNSUPPORTED_TYPESCRIPT_SYNTAX`, because `src/utils/proxyGuard.ts` uses TypeScript parameter properties. `npm run dev` is unaffected.

---

## 3. Existing Product Backlog (Pre-Audit)

- **Normalised price sorting**: Saved place price sorting currently compares raw numeric price values without normalising across currencies or billing frequencies (`night`/`week`/`month`).
- **Accommodation editor details**: Additional deposit, cleaning fee, and structured cancellation deadline fields are planned for a future slice.
- **Trip & Lifestyle Plan CRUD**: Editing/deleting individual trip stops, bookings, checklist items, and lifestyle plan slots is planned for a future slice.
- **Seasonal Calendar year selector**: Dynamic year selection and direct Trip → Seasonal Calendar synchronisation are planned.
- **AI Assistant privacy notice & modal focus trapping**: Explicit opt-in banner before sending profile summaries to Gemini AI Research, plus full keyboard focus trapping across modals.
