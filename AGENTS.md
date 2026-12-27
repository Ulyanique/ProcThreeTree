# Repository guidance

## Upstream review and compatibility

- The canonical upstream is `https://github.com/SamG-Coder/ProcThreeTree`; `origin` is the fork and must not be mistaken for upstream.
- At least once per month, run `npm run check:upstream` from the current checkout and review the reported commits. The check fetches the upstream default branch to a private local ref and reports differences only; it does not merge or apply code.
- For a candidate change, inspect its full diff and relevant history, then port it deliberately rather than merging upstream wholesale. Preserve this fork's changes and test the resulting behavior.
- Project/recipe compatibility is a release requirement: retain existing JSON field meanings and defaults, keep old theme IDs and URL parameters valid, and add migrations only when unavoidable. Add or update round-trip fixtures for any serialized format change. Do not silently discard unknown recipe fields.
- Before proposing a port, run the relevant tests and web/offline build guards; document intentional incompatibilities explicitly.

## UI and implementation

- Keep editor chrome monochrome; distinguish states through contrast, shape, labels, and focus indicators rather than hue. Do not alter tree/material output palettes or recipe data as part of UI theming.
- Prefer incremental module boundaries with explicit inputs/outputs. Add focused tests for extracted behavior and keep existing project files and exports compatible.
