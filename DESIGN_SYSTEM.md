# Design system

## Existing identity

NomadHQ is a calm and useful planning workspace, not a booking-site clone. The inspected implementation uses warm off-white (#FAF9F6), navy (#0F1E36), teal accents and slate neutrals. Preserve the established light/dark appearance, Tailwind utilities, existing icon library and category/status metadata. These are current visual defaults, not a mandatory rebrand.

| Token | Guideline |
|---|---|
| Primary shell/action | Navy #0F1E36; teal emphasis |
| Canvas | Warm off-white #FAF9F6; slate-950 dark |
| Display | Plus Jakarta Sans |
| Body | DM Sans |
| Data/monospaced | JetBrains Mono or tabular numerals |
| Icons | Lucide; paired with labels or accessible names |
| Panels | Rounded cards/modals, subtle existing borders, consistent gaps |
| Status | Explicit label + icon/colour; never colour alone |

## Layout

Desktop uses sidebar navigation; mobile uses five-tab bottom navigation with prominent Quick Save. Keep top-bar actions compact, map and list complementary, and information hierarchy clear. Provide safe-area padding in standalone mobile mode, keep controls reachable and avoid bottom-nav overlap. Do not add redundant hero copy, decorative counters or badges that displace planning information.

## Components and states

- Place card: name, category, city, actionable status, price/frequency and meaningful attributes; expose source/verification.
- Place editor: required identity/location/category; progressive category-specific details; manual edit of inferred fields.
- Map: legible category markers, selection linked with list, accessible list alternative; unknown coordinates stay visible in list.
- Compare: aligned rows/columns, comparable units/dates, unknown distinct from zero, highlight relevant differences.
- Destination profile: monthly climate, work-hour compatibility, costs, safety and immigration warnings, explicit sources.
- Trip stay: dates, chosen plan/places, checklist, budget and warnings.
- Show meaningful empty states with working actions, progress indication, actionable errors and confirmation of destructive changes. Never use silent failures or fake loading data.

## Accessibility and usability

Target WCAG 2.2 AA in future validation. Use semantic native controls, descriptive labels, keyboard navigation, visible focus, accessible dialogs (focus trapping/restoration and Escape), sufficient contrast and reduced-motion support. Aim for 44px touch targets and comfortable type sizes. Maintain layout at 320px width, larger phones, tablet and desktop. Check zoom, long place names, multi-line titles, amounts, night shifts, dark mode and offline.
