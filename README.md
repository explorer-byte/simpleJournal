# Micro Journal

A simple, fast, and private micro-journaling app for daily reflection with
minimal friction. Each entry is intentionally small and structured:

- a short text (a one-liner or a few lines, up to 500 characters)
- one or more tags (e.g. `#work`, `#mood`, `#fitness`)
- a mood selection (Rough / Low / Okay / Good / Great)
- a simple numerical day rating (1–5)

The goal is a sustainable reflection habit: an entry should take under
10 seconds, so mood and rating start pre-selected, common tags are one tap,
and Ctrl/⌘ + Enter saves.

## Principles

- **Simplicity over feature richness.** No accounts, feeds, or settings maze.
- **Local-first and private.** Entries are stored only in your browser's
  `localStorage` on your device. The app makes no network calls and has no
  analytics. Export/import JSON to move or back up your entries.
- **Clarity over insights.** A calm chronological list grouped by day, a
  gentle streak counter, and search/tag filtering. No charts or "insights"
  in the MVP.

## Run it

No build step and no dependencies. Either open `index.html` directly in a
browser, or serve the folder:

```sh
python3 -m http.server 8000
# then visit http://localhost:8000
```

Note: entries are stored per browser and per origin, so entries saved from
`file://` and from `http://localhost:8000` are separate stores. Pick one way
of opening it and stick with it (or export/import to move entries).

## Files

- `index.html` — page structure
- `styles.css` — calm, lightweight styling with light/dark support
- `app.js` — entry logic, local storage, rendering, export/import
- `tests/app.test.js` — unit tests for the pure logic

## Test

```sh
node --test
```

## Possible later, only if the habit sticks

- A daily reminder (opt-in, local)
- Installable PWA wrapper for phone home screens
- Optional encrypted sync — only if local-first ever stops being enough
