# Known issues and validation backlog

Source inspection on 24 December 2026 (main snapshot before docs). These are observations to reproduce, not proof of runtime failures. No build, test suite, deployment or live provider call was run during this documentation work.

| ID | Priority | Observation / check |
|---|---|---|
| K01 | P0 | package.json has lint/build/dev scripts but no test script or CI workflow in the inspected tree. Run engines.test.ts, document runtime versions and establish CI. Validate node server.ts start against deployment runtime. |
| K02 | P0 | storageAdapter.load catches errors and returns demo initial state; context auto-persists state. Corrupted storage may be overwritten. Preserve original, validate state and provide recovery. Backup import checks only basic shape; confirm schema versions and explicit replacement. |
| K03 | P0 | URL parser uses substring host matching and decodeURIComponent; test misleading domains, malformed percent escapes, out-of-range/missing coordinates and short links. Ensure parser exceptions return useful manual fallback. |
| K04 | P0 | Import/export: review CSV quoting/newlines and formula injection, KML/KMZ archive size limits and untrusted descriptions, GeoJSON coordinate validation, double imports and potential referential collisions. |
| K05 | P0 | Optional assistant/open server endpoints: verify authorization, rate limiting, context minimisation and error redaction before public deployment. Server system prompt says proposedAction while response schema and UI use proposedPlace; align contract and runtime validate. Test configured Gemini model availability without assuming it works. |
| K06 | P1 | destinationScoring.ts constructs a fixed 2026 date for travelMonth. Support selected year/date, test DST transitions and keep warning gates independent of score. |
| K07 | P1 | tripValidator.ts compares estimatedMonthlyBudgetGBP fallback against preferredCurrency budget and formats as preferredCurrency. Verify normalisation for non-GBP preferences; add tests. |
| K08 | P1 | Visa tracker groups logs by country and uses last array item for per-entry rule; rolling/yearly totals can double count overlapping logs. Validate sorting, overlap, inclusive days, future dates and jurisdiction-specific rule boundaries. |
| K09 | P1 | Review dataStatus and source provenance for imported/verified research; current Destination.dataStatus supports demonstration/awaiting_research. Add a backwards-compatible verified status only when actual research evidence is available. |
| K10 | P1 | Vite PWA config caches map tiles; verify current OSM tile usage/caching terms, deployment install/update behaviour, and offline limitations. Test device safe areas and stale service-worker assets. |
| K11 | P1 | Review stable IDs, duplicate/dangling references after deleting places/collections/plans, import migrations and multi-tab writes; validate with realistic records. |
| K12 | P2 | No Firebase or Google Maps Platform API configured. Booking.com/Hostelworld are redirects/manual quotes. Do not present these as live sync or live booking results. |

When resolving an issue, include a reproduction/test, the change, and verification; update this document. Keep confidential details out of public issues.
