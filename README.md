# NomadHQ — Digital Nomad Planner

A mobile-first, local-first travel and lifestyle planning workspace for remote workers. Save places from across the web, organise them by city, compare accommodation and workspaces, build a realistic lifestyle budget, and plan multi-city trips around work commitments.

## Current implementation

NomadHQ is a React / TypeScript / Vite application with an Express server, Tailwind styling, Leaflet maps, browser-local persistence and PWA support. The optional Gemini planning assistant uses a server-side API key. This is a personal planning prototype, not a live booking engine, verified travel-advice service or multi-user cloud product.

- **Home:** personal dashboard and planning shortcuts.
- **Explore:** destination research, seasonal suitability and personal match scores.
- **Saved:** place library, collections, map, quick-save links and file import/export.
- **Trips:** stays, readiness checklists, expenses, lifestyle plans, budgets, work hours and visa tracker.
- **Profile:** preferences, theme, data management and backups.

## Development

Use the existing lockfile (`bun.lock`) and a Node/Bun version compatible with the repository's dependencies. From the repository root:

```sh
bun install --frozen-lockfile
bun run dev
```

Open the URL printed by the server (port 3000 by default). Set `PORT` if needed. Use `.env.example` as the template for local configuration; Gemini is optional. Never commit a populated `.env`.

Checks to run before changing code:

```sh
bun run lint
bun run build
bun x tsx --test src/utils/engines.test.ts
```

The test file exists but no test script is currently declared in package.json. The commands above are recommended for validation; they were not executed in the documentation-only change. Check the deployed runtime's compatibility with the existing `start` script before a production release.

## Documentation

| Document | Use |
|---|---|
| [AGENTS.md](AGENTS.md) | Mandatory repository workflow for coding assistants |
| [AI_STUDIO_SYSTEM_INSTRUCTIONS.md](AI_STUDIO_SYSTEM_INSTRUCTIONS.md) | Copy into AI Studio's development system instructions |
| [PRODUCT_SPEC.md](PRODUCT_SPEC.md) | Product goals, workflows and acceptance criteria |
| [ARCHITECTURE.md](ARCHITECTURE.md) | Current stack, code map and future architecture |
| [DATABASE_SCHEMA.md](DATABASE_SCHEMA.md) | Data contracts, persistence and migration rules |
| [INTEGRATIONS.md](INTEGRATIONS.md) | Provider capabilities and restrictions |
| [DESIGN_SYSTEM.md](DESIGN_SYSTEM.md) | UI conventions and accessibility |
| [SECURITY.md](SECURITY.md) | Privacy, secrets, import and service requirements |
| [ROADMAP.md](ROADMAP.md) | Prioritised feature and hardening work |
| [KNOWN_ISSUES.md](KNOWN_ISSUES.md) | Observations and validation gaps |
| [CHANGELOG.md](CHANGELOG.md) | Changes and release notes |

## Data and trust

Demo prices, exchange rates, visa summaries and destination ratings are not verified facts. Record provenance, last-verified dates and uncertainty. Save a JSON backup before clearing browser data, changing devices or migrating the storage schema. Local data is not automatically synced between devices.

Originally generated with Google AI Studio. The GitHub repository is the source of truth for versioned implementation and development decisions.
