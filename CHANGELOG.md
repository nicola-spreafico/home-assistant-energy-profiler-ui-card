# Changelog

## Unreleased

- Add the cycle history to the Cycles topic: every saved cycle, newest first, compared with the average, with sources, savings and grid cost on tap. It needs an Energy Profiler version that stores completed cycles as long-term statistics.

- Compact the dashboard summary: prioritize power and consumption, move cost/cycle energy to a secondary line, and reduce spacing, source legends and battery coverage rows.

- Redesign the detail dialog as a visual profile with seven topic views instead of a long sensor inventory.
- Add daily Lean-statistics history, source donuts, cost bars, operating-mode breakdown and benchmark visuals.
- Add side-by-side live / completed / average cycle comparisons, formatted durations and elapsed-time estimates.
- Give battery coverage and battery/solar readiness dedicated planning cards.
- Move the complete measurement reference behind its own topic and group search by semantic category and context.
- Load and cache history on demand, with distinct missing-data and error states.
- Preserve the compact card and existing YAML configuration.


## 0.1.0 — Unreleased

- Add compact appliance summary with current power, period consumption, cost and cycle energy.
- Add native modal details grouped by measurement context with search and period selection.
- Display available self/grid or solar/battery/grid energy shares.
- Display integration-provided cycle battery coverage and readiness estimates.
- Support renamed entities, explicit overrides and a visual editor.
- Add English/Italian localization, responsive layout and theme support.
- Add standalone demo, unit/browser tests, HACS metadata and draft-release automation.
