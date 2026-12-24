# Security and privacy

## Current trust boundary

The application is local-first. Browser storage is not an inherently encrypted vault and is tied to the browser/origin. A private GitHub repo does not secure a publicly deployed service. The Express assistant endpoint sends selected app context to Gemini when used; inspect consent, minimisation and production access controls before wider deployment.

Do not store passport numbers/scans, payment details, access tokens, full booking confirmations or unnecessary personal identifiers. Passport nationality may be a user preference for research, not proof of eligibility. Treat itinerary, exact accommodation, routines, notes and spending as private.

## Required engineering controls

- Use environment variables or managed secrets for privileged API keys. Keep only placeholder values in .env.example. Never bundle server keys, write secrets into prompts, commit credentials or log them. Rotate any exposed credentials.
- Add authentication, per-user authorisation, bounded requests, rate limits, abuse controls and sanitised errors before exposing secret-backed APIs publicly. Use server-side validation; a hidden UI button is not access control.
- Minimise AI request context and make external transmission clear; avoid sending exact addresses, personal notes, names or travel dates unless needed and consented to. Validate output shape, enums, ranges and actions, and preview before any change. Do not trust injected instructions from links, files or model output.
- Validate HTTP(S) URLs and exact permitted provider domains; reject malformed encodings, userinfo and unsafe protocols. The current URL endpoint parses strings, not remote pages. If adding network fetch/redirect expansion, review SSRF controls for private/reserved IPv4/IPv6, DNS resolution/rebinding, every redirect, protocols, destination and resource limits. Do not claim a simple hostname filter provides complete protection.
- Validate file type, size, nesting, record count and archive expansion before import. Reject executables, dangerous XML processing, zip bombs, malformed coordinates and duplicates; treat markup as text. Escape user-generated text in all HTML and prevent spreadsheet formula injection on export.
- Design robust backups and migrations. Do not clear corrupt storage automatically; report errors and provide recovery. Label reset/demo imports and require confirmation prior to replacement.
- PWA: do not cache private API responses or credential-bearing content; check third-party cache terms. Keep offline shell and data persistence separate from live availability.
- Log errors without private URLs, assistant context or provider responses. Use minimal retention and no undisclosed analytics. Provide export and deletion controls; optional sync must include revocation, conflict handling and account deletion.

No formal security assessment has been performed. See KNOWN_ISSUES.md for concrete code-review observations. Report potential vulnerabilities to the repository owner privately; do not include user data or working credentials in issue examples.
