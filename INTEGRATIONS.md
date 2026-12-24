# Third-party integrations

The starting principle is **save links now, connect permitted APIs only when needed**. No external platform is a required dependency for saving personal records.

| Provider | In inspected app | Next / constraints |
|---|---|---|
| Google Maps | URL-structure parser, external search/directions links, optional place ID | Verify official Maps URLs/Places/Routes docs before adding API search or routing. Preserve attribution, permitted storage and API key restrictions. Do not imply embedded map is Google Maps. |
| Google My Maps | Detect link; KML/KMZ/CSV/GeoJSON import; KML/CSV/GeoJSON export | Manual import/export. Do not promise personal lists or live sync without a supported, authorised API. Review imported layers/categories, duplicate policy and data permissions. |
| OpenStreetMap | Leaflet map tiles with attribution; distance/time estimates | Review tile usage/caching policy before production; do not promise offline map coverage. Keep attribution visible. |
| Booking.com | Search redirect and user-entered listing quotes | Partner integration only with authorised access and current terms. No fake availability or price scraping. |
| Hostelworld | Search redirect and manually recorded dorm/private prices | Same: authorised partner access required before live claims. Keep room-type distinction. |
| Airbnb, Agoda | External search and listing links | Use approved access if available; otherwise manual quote/link. |
| Trip.com, Tripadvisor, Reddit, social URLs and direct sites | URL/provider recognition | Suggestions from visible URL text only; no login bypass or unsupported extraction. |
| Gemini | Optional server endpoint and structured place proposal | Server key, user opt-in/minimised context, explicit confirmation, validation, errors/fallback. No autonomous booking or trusted legal research. |
| Currency | Demo/manual exchange rates | Optional approved FX source later, with date/base currency/cache/failure states. |
| Notion | No direct connector in app | Future user-authorised research import/export, mapping and preview; no assumed access to private workspace. |

## Integration contract

Each provider adapter documents its mode: manual, redirect, import/export, authorised API, or unavailable. Store original link, provider/external ID and provenance. If a short link, redirect or unsupported domain cannot be parsed from its URL structure, ask for manual name/city/category instead of guessing. Confirm location pins (map-centre coordinates are not necessarily a place). Compare quotes for matching dates, room/access type, occupancy, currency and fees. Show collected date, not a fabricated live timestamp. Verify a generated search URL against the provider before release.

For maps, current straight-line/Haversine-derived estimates are not routes. Label estimates and offer a real directions link. Keep permitted user-owned notes separate from licensed provider data.

Before a paid or network integration: confirm access and permissions, review official current documentation and terms, document data retention/attribution and cost, add server-side credential management/quotas/timeouts, implement error and no-key modes, add contract tests, and obtain owner approval. Never reverse-engineer private endpoints or circumvent access restrictions.

## Official documentation starting points (verify current requirements)

- Google Maps Platform: https://developers.google.com/maps/documentation
- Google My Maps Help: https://support.google.com/mymaps/
- Booking.com partner documentation: https://developers.booking.com/
- Hostelworld: https://www.hostelworld.com/
- OSM tile policy: https://operations.osmfoundation.org/policies/tiles/
- Gemini API documentation: https://ai.google.dev/gemini-api/docs

No partner credentials, quotas, current eligibility or live service capabilities were verified in this documentation change.
