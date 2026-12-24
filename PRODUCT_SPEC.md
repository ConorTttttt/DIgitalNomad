# Product specification

## Product vision

NomadHQ is a personal operating system for location-independent living. The first useful workflow is **discover → save → organise → compare → plan → travel**, without requiring a paid provider connection or spreadsheet.

Primary persona: a remote worker planning stays of several weeks/months, initially comparing destinations against UK working hours (09:00–17:00, Europe/London), accommodation costs, reliable internet, coworking, fitness, lifestyle, climate and legal/safety constraints. The work schedule, budget, passport and interests must be editable; do not infer citizenship from residence.

### Geographic scope

- Main Asia catalogue: Thailand, Vietnam, Malaysia, Indonesia, Cambodia, Laos, Philippines, Singapore, Brunei, Timor-Leste, Taiwan, Japan, South Korea, Sri Lanka and Nepal.
- Main South America catalogue: Colombia, Ecuador, Peru, Bolivia, Chile, Argentina, Uruguay, Brazil and Paraguay.
- Keep Guyana, Suriname and French Guiana in a separate exploratory section. Exclude Myanmar, Venezuela and Falkland Islands from the initial planning catalogue, not from a user's ability to record custom research.
- Organise by region/country/city/neighbourhood; do not imply all Asia entries are Southeast Asian. International expansion should use data rather than hard-coded view logic.

## Core workflows and acceptance criteria

| ID | Workflow | Acceptance criteria |
|---|---|---|
| P01 | Save a place manually or by link | Name, category, city/country, notes and original URL are editable; inferred data is previewed; duplicates are suggested but not silently merged; save works without API credentials. |
| P02 | Organise | Filter/search by destination, category, status, tags and collections; edit or move a saved place; record persists after refresh. |
| P03 | Compare options | Compare equivalent stay dates/price frequency/currency and relevant attributes; show missing fields, fees, deposits and source; never claim availability from an old quote. |
| P04 | Explore geographic relationships | Place markers reflect selected city/filters; places without coordinates remain in list; show distance estimates distinctly from routed travel time; open directions externally. |
| P05 | Build a lifestyle plan | Select accommodation, coworking, gym, food and other costs; show monthly and stay total in preferred currency, inclusions and alternative/backup places; avoid duplicates in costs. |
| P06 | Plan trip | Add/reorder dated stays and select preferred lifestyle/place records; show date conflicts, readiness checklist, transport notes, planned versus actual expenses. |
| P07 | Schedule remote work | Convert employer-zone hours on chosen dates including GMT/BST, non-hour zones and overnight/day changes; compare workspace access and suggest backup research. |
| P08 | Research destinations | Show climate by month, internet, power, mobile network, neighbourhoods, accommodation types, costs, community and safety with provenance. Unknown data and demonstration records are explicit. |
| P09 | Check immigration | Show entry conditions, remote-working permission, employment restrictions, tax/employer considerations and day-count tracker separately; show official sources and last verification; never treat a tracker as legal approval. |
| P10 | Portability | Export complete versioned JSON backup, import with validation and clear overwrite/merge choice; support map files and preview the records for import. Recover safely from malformed files. |
| P11 | Personalise | User controls work days/time zone, budget, currencies, stay length, accommodation preference, speed/call requirements, lifestyle and maximum finish time. |
| P12 | AI planning (optional) | Answer from available data, label uncertainty, reveal external-data use, preview structured suggestions, require confirmation before any changes. App remains useful without Gemini. |

## Main navigation

- **Home:** current/next stay, urgent reminders, working hours, budget and quick actions.
- **Explore:** searchable destination cards, research profiles and seasonal filtering.
- **Saved:** place cards/map, categories, collections, status and imports/exports.
- **Trips:** itinerary/stays, lifestyle plans, working hours, costs, checklist and visa tracker.
- **Profile:** preferences, privacy, currency settings, backup, reset and install.

## Place categories

Accommodation (apartment, hotel, hostel dorm/private, coliving); work (coworking, work cafés); fitness (gym, pool, yoga); food and essentials (restaurants, supermarket, pharmacy, healthcare, laundry); transport, outdoors, attractions and social activities; custom categories. Required fields should be minimal, with category-specific detail optional.

Coworking: internet, opening and membership access, call booths, desk/meeting space and redundancy. Gym: passes, free weights, equipment, showers and hours. Accommodation: room type, recurring/date-specific rates, fees/deposits, cancellation, Wi-Fi, workspace, kitchen, air conditioning, shared facilities and booking status.

## Scope boundaries

First priority: reliable local-first place management and journey planning. Real-time provider rates, cloud accounts/sync, collaborative/public collections, calendar integrations and automation are future work. No automatic bookings, financial transactions, guarantees of legality or safety, or imitation of other travel platforms.

## Success measures (proposed)

Track via opt-in research/testing rather than hidden analytics: time to save a place; save-to-plan completion; duplicate handling; ability to recover a backup; mobile usability; accurate dates/costs; proportion of important research fields with sources. Test with a Chiang Mai or Da Nang sample trip without relying on live keys.
