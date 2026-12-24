# Roadmap

Order is recommended, not a commitment to deadlines. Start by validating current code rather than rebuilding existing features. Work in small vertical slices with acceptance checks.

| Priority | Milestone | Outcome / exit criteria |
|---|---|---|
| P0 | Establish baseline | Confirm clean dependency install, typecheck, build, regression tests and dev/production startup. Reproduce KNOWN_ISSUES.md; add test script and CI after approval. No feature regressions. |
| P0 | Protect user data | Validate backup/restore, schema versions, corrupt state, quota errors, deletion references and empty-demo separation. Round-trip personal records with stable IDs. |
| P0 | Harden imports and optional AI | Safe link parsing, robust CSV/KML/KMZ/GeoJSON import, preview/duplicate choice, error handling and consent, rate limits before public deployment. |
| P1 | Saved-place experience | Improve fast capture, filters, collections, custom categories and detail forms. Verify accommodations, gyms & coworking with real user-entered examples. Compare alternatives on useful attributes and dates. |
| P1 | Maps and proximity | Validate marker accuracy, category/collection filtering, multiple places and travel-estimate labels. Confirm My Maps import/export round trips and attribution. |
| P1 | Lifestyle and trip planning | Test linking saved places to budget plans/stays, day/night boundaries, included costs, fees, backup options, readiness checklist and planned/actual costs. |
| P1 | Time and travel research | Correct year/date-based scoring and mixed currency budgets; validate time zone/DST, visa day counting, overlapping stays, warning gates. Import researched Asia and South America data with explicit sources, confidence and verification dates. |
| P2 | Optional Google Maps services | Confirm credentials, permitted terms, costs and actual need; add approved Places/Routes adapters with manual fallback. |
| P2 | Booking provider access | Validate redirect links, track manual dated quotes; investigate authorised Booking.com/Hostelworld partner access only if available and valuable. |
| P2 | Sync and accounts | Decide cloud provider, authentication, privacy, migration and conflict strategy. Existing account-free local mode remains available. |
| P3 | Advanced intelligence | Optional verified research refresh, smarter comparison, AI proposals, calendar export, shared collections and work-calendar planning with permission. |

## Suggested next feature task

After baseline validation, implement one end-to-end saved-place improvement based on actual use: a quick-save form with editable inferred fields, original link and provider, optional price/period, duplicate suggestion, reliable persistence and a verified map/list view. Test a coworking link, gym record and accommodation quote, plus a malformed link and reload. Do not create a second parallel place model.
