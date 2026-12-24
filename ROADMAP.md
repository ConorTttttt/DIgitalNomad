# NomadHQ Roadmap

## Completed Milestones

### Milestone 1 — Core Local-First Nomad Workspace
- Five-tab responsive PWA shell (`Home`, `Explore`, `Saved`, `Trips`, `Profile`) with light/dark mode and UK demonstration dataset clearly labelled.
- Date-aware IANA working-hours overlap calculator (handling GMT/BST, fractional offsets such as Nepal/Sri Lanka, and overnight shifts).
- Destination suitability scoring with separate legal/visa/safety gates that never hide unresolved immigration or safety risks.
- Saved places, collections, lifestyle plans, multi-stay trips, expenses, visa stay logs, and local-first `localStorageAdapter` with JSON backup/restore and CSV export.

### Milestone 2 — Core Data Integrity & Saved Place UX
- Deterministic Place Editor & Quick Save state hydration and Escape-key dismissal.
- Honest unpinned coordinates (`Unpinned` label + interactive OpenStreetMap click-to-pin picker; removed synthetic coordinate jitter).
- One-click duplicate provider link attachment and backwards-compatible `migrateAppState`.

### Milestone 3 — Extended Google Maps Integration & Compliance Audit
- Local browser Google Takeout `.zip` / `Saved Places.json` / `.csv` importer with interactive preview, category suggestions, collection mapping, and intra-batch duplicate merging.
- Improved Google My Maps KML, KMZ, and CSV multi-collection import/export with CSV formula neutralisation.
- Official **Open in Google Maps** buttons and 20-Place-ID **Shortlist Export**.
- PWA Web Share Target (`/share-target`) with manual paste-link fallback.
- Optional Google Places API (New) autocomplete & search via hardened server proxy (`/api/places/*`) with strict data separation, OpenStreetMap compliance gating (`canPlotPlaceOnOpenStreetMap`), required Google attribution, rate limits, and daily budget controls.

### Milestone 4 — Optional Cross-Device Cloud Synchronisation (Firebase Spark Plan)
- Optional Google sign-in via Firebase Authentication and record-level per-user Cloud Firestore synchronisation (no billing or paid services required).
- Preserved local-first `localStorageAdapter` and account-free default mode, plus full JSON backup/restore compatibility.
- Interactive **Cloud Sync Migration Preview** modal with demo-seed exclusion, duplicate detection/merging, restricted third-party API field exclusion, and per-record conflict resolution (`Keep local`, `Keep cloud`, `Keep both`).
- Offline editing via Firestore multi-tab IndexedDB persistence + local outbox/tombstones with automatic reconnection sync and live conflict surfacing.
- Hardened per-user `firestore.rules` linted with `@firebase/eslint-plugin-security-rules` and verified against 12 adversarial payloads.

---

## Upcoming Planned Milestones

1. **Saved Place Pricing & Trip Editing Polish**:
   - Normalised monthly-equivalent price sorting across currencies and frequencies.
   - Accommodation cleaning fee, tax, deposit, and cancellation terms in Place Editor.
   - Granular Trip & Lifestyle Plan CRUD editing (delete individual stays/checklist items and edit linked daily routine items).
2. **Dynamic Seasonal Calendar**:
   - Multi-year selector for seasonal weather/hazard planning and Trip → Seasonal Calendar overlay.
3. **Optional Google Data Portability API Integration (Planned Separately)**:
   - User-authorised OAuth one-way Saved Maps archive import once Google Data Portability API scopes are formally reviewed and approved (no unsupported two-way Google Maps sync).
4. **Optional Calendar, Email & AI Privacy Enhancements**:
   - Explicit opt-in summary confirmation before sending optional profile context to the AI Planning Assistant.
   - Optional Google Calendar / ICS export for trip stays and remote working blocks.
