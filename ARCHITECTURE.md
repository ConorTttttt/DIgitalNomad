# Architecture

## As observed on 24 December 2026

The GitHub main branch contains a local-first PWA prototype. The implementation snapshot precedes this documentation change; existence of components does not prove production readiness.

| Layer | Current technology |
|---|---|
| UI | React 19, TypeScript, Vite, Tailwind CSS, Lucide, Motion |
| Map | Leaflet with OpenStreetMap tiles, external Google Maps directions |
| State | React context, shared domain types |
| Persistence | Storage adapter using browser localStorage |
| Server | Express, Vite middleware in development, static dist in production |
| AI | Optional server-side @google/genai call |
| PWA | vite-plugin-pwa / Workbox, manifest, installation hooks |
| File import | JSZip for KMZ, KML/CSV/GeoJSON parsers |
| Tests | node:test + tsx, engine regression file |
| Dependency lock | bun.lock |

Firebase, authenticated multi-user storage, Google Maps Platform APIs and live booking provider APIs are not configured in the inspected source.

## Code map

- `src/App.tsx`: shell, navigation, global modals.
- `src/components/views/`: main user-facing views and trip panels.
- `src/components/modals/`: place editing, quick save, onboarding and assistant.
- `src/components/shared/`: interactive map and semantic UI labels.
- `src/context/NomadContext.tsx`: central typed state operations.
- `src/types/nomad.ts`: current domain contracts.
- `src/data/destinations.ts`, `src/data/seedData.ts`: catalogue and demo fixtures.
- `src/services/storageAdapter.ts`: local persistence, backup and destination import.
- `src/services/accommodationProviders.ts`: redirect/search URL provider adapters.
- `src/utils/`: pure budget, time zone, scoring, validation and import/link parsing engines.
- `src/hooks/usePWA.tsx` and `vite.config.ts`: offline shell/install/assets.
- `server.ts`: HTTP endpoints and serving of the frontend.

## Data flow

```
User interaction → view/modal → typed context operations → state
                                     ↓
                               storage adapter → localStorage
                                     ↓
                        backup/export, validated import

State + preferences → pure calculation/validation utilities → UI results
External link → parser/preview → user confirmation → saved place
Opt-in Gemini question + minimised context → Express → Gemini → preview → confirmation
```

Preserve stable IDs and explicit references. Shared domain logic must not live in JSX. Keep provider-specific behaviour in adapters, and retain a manual fallback. No external call is necessary for ordinary local CRUD.

## Current server contract

| Method | Path | Purpose |
|---|---|---|
| GET | /api/health | Reports mode and configuration availability |
| POST | /api/extract-link | Validates and parses URL structure; no webpage fetch in current implementation |
| POST | /api/assistant | Optional Gemini planning question; returns answer/caution and potential proposedPlace |

Treat client and third-party output as untrusted; see SECURITY.md. Document schema and error response changes. Keep server-only secrets and do not expose raw provider errors.

## Proposed evolution (not yet implemented)

1. Harden local persistence, validation, migrations and tests; retain offline UX.
2. Consider IndexedDB if storage size/transactions become limiting. Keep adapter interfaces compatible or migrate explicitly.
3. Optional Firebase Auth + Firestore or another approved backend for encrypted-in-transit per-user sync; choose only after approval. Define tenancy, rules, conflict resolution, offline queue, export/delete and migration/rollback before shipping. No blanket collection reads or global user document.
4. Add provider adapters only when access, terms and cost are confirmed; server proxy for secret-backed APIs; rate limits, budgets, attribution and graceful failure.
5. If backend grows, separate route handlers and services from server bootstrap; preserve one app contract.

Do not replace the stack just because a framework is newer. Record architecture decisions with context, alternatives, migration risks and decision date.
