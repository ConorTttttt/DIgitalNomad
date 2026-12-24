# Data model and persistence

## Source of truth

Current TypeScript interfaces in `src/types/nomad.ts` define the implementation. The app persists a single `NomadAppState` snapshot through `src/services/storageAdapter.ts` under `nomadhq_local_state_v1`. JSON export wraps data with app name, exportedAt and schemaVersion. This is **not yet a database server or shared account**.

| Entity | Keys and important fields | Relationships |
|---|---|---|
| UserPreferences | name, residence, optional passport nationality, employerTimeZone, workStart/EndTime, workingDays, monthlyBudget, preferredCurrency, interests, work/access needs | one local profile |
| Destination | id, city, country, continent, timeZone, lat/lng, localCurrency, climate, remote work/safety ratings, costEstimate, immigration, neighbourhoods, sources, dataStatus | static catalogue + custom destinations |
| SavedPlace | id, name, category/custom label, city/country, destinationId, address/coordinates, website, googlePlaceId, providerLinks, tags/notes, price/frequency, datePrices, status/priority, timestamps | references destination; optional collections and trips |
| PlaceProviderLink | id, provider, url, externalId, quotedPrice, currency, frequency, checkIn/checkOut, notes | nested within place |
| PlaceDatePrice | id, startDate/endDate, amount, currency, frequency, provider | nested within place |
| CoworkingDetails | pass prices, internet, access, call booths, equipment, backups | optional saved-place extension |
| GymDetails | passes, access, equipment, facilities | optional saved-place extension |
| AccommodationDetails | accommodation type, rates, dates, fees, deposit, amenities, workspace, booking status | optional saved-place extension |
| PlaceCollection | id, name, description, destinationId, timestamps | references via place.collectionIds |
| LifestylePlan | id, destinationId, city/country, name, isPreferred, items, backup place IDs | item.savedPlaceId references saved place |
| LifestylePlanItem | id, category, monthlyAmount, currency, includedInAccommodation, notes | nested in plan |
| Trip | id, name, stays, expenses, timestamps | contains destination stays |
| DestinationStay | id, destinationId, arrival/departureDate, plan/selected place IDs, visaStatus, transport, checklist | nested within trip |
| ExpenseItem | id, stayId, category, amount, currency, date | nested in trip |
| VisaStayLog | id, country, entry/exitDate, countingRule, maxAllowedDays | personal tracker separate from immigration research |
| ExchangeRatesConfig | mode, lastUpdated, ratesFromGBP | one local settings record |
| SourceReference | id, label, URL, verifiedDate, confidence, notes | destination evidence |

Root state also contains theme, savedDestinationIds, destinationNotes, customDestinations, collections, savedPlaces, lifestylePlans, trips, visaLogs and exchangeRates. Demo markers are present on selected records; do not confuse fixtures with user records.

## Invariants

- Stable unique IDs. Do not derive foreign keys from mutable place names. Repair or surface dangling references when deleting or migrating an entity; never silently remove another user record.
- Dates are ISO calendar dates where day precision is meant; timestamps are ISO instants. For stays, checkout is exclusive for nights. Visa counting is a separately configured rule; verify and deduplicate overlapping entry dates.
- Coordinates require finite valid latitude/longitude pairs. Missing location is unknown, not (0,0).
- Monetary values retain currency and pricing frequency. Rates are units of target currency per GBP; use one conversion utility. Reject invalid/zero rates and avoid mixed-currency raw sums. Retain amount precision; round at display boundary.
- Distinguish zero from missing. Optional amenities distinguish false and unknown.
- Preserve source URL, observed/verified date, confidence and demo status. Provider IDs are provider-scoped.
- Escape rendered text; no credentials, untrusted executable markup or payment details in records.

## Backup and migration requirements

Use versioned, validated import. Present a preview, schema compatibility and explicit replace/merge choice. Reject corrupted/oversized data before mutation. Back up current state, migrate copies with deterministic steps, preserve user data and IDs, test old versions and rollback. Handle future versions without silently overwriting them. Report storage failure and do not overwrite malformed storage with demo data. Confirm destructive reset/delete. Add tests for relationships, duplicate imports and recovery.

## Proposed cloud model

Not implemented: shared read-only destination catalogue with provenance plus per-user profiles, saved places, collections, lifestyle plans, trips, visa logs and exchange settings keyed by authenticated owner. Use user-scoped references, server-enforced ownership, version/conflict metadata, deletion policy and migration from validated local export. Keep private notes and sensitive itinerary separate from any deliberately shared collection. Decide sync provider, auth and resolution strategy before implementation; do not hard-code Firebase into existing local state.
