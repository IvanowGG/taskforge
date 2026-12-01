<div align="center">

<img src="web/public/favicon.svg" width="72" alt="taskforge logo" />

# taskforge

**A self-hosted, real-time kanban workspace you can make look exactly how you like.**

[![CI](https://github.com/IvanowGG/taskforge/actions/workflows/ci.yml/badge.svg)](https://github.com/IvanowGG/taskforge/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/IvanowGG/taskforge)](https://github.com/IvanowGG/taskforge/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-8b5cf6.svg)](LICENSE)
![Node 24](https://img.shields.io/badge/node-24-339933?logo=node.js&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?logo=typescript&logoColor=white)
![React 19](https://img.shields.io/badge/React-19-61dafb?logo=react&logoColor=black)
![Docker](https://img.shields.io/badge/docker-compose-2496ed?logo=docker&logoColor=white)

<img src="docs/screenshots/hero.png" alt="taskforge kanban board with the Midnight theme and aurora background" width="100%" />

</div>

> taskforge is a remake of my earlier **taskboard** project, a zero-dependency kanban board
> (node:sqlite, REST API with optimistic versioning, SSE live updates, vanilla JS UI). It keeps that backend's
> best ideas (atomic version checks, 412 conflicts, Server-Sent Events, Argon2id + CSRF) and adds a TypeScript
> Fastify API, a React interface, multiple boards, three views and a deep appearance system.

## Features

**Work**
- Multiple boards, each with its own columns (add, rename, delete, colour-coded)
- Drag and drop cards within and between columns (dnd-kit, mouse, touch and keyboard), saved with fractional positions so a move is one write
- Cards with a **Markdown** description (GFM tables, lists, code; raw HTML is never rendered), checklists with a progress bar, labels, five priority levels and due dates
- **Team features**: assignees (avatars on cards), Markdown **comments**, and **due reminders** pushed live to the assignees' open tabs (toast plus a browser notification when allowed); admins add members from the settings panel
- **Kanban, list and calendar** views (calendar weeks start on Monday, overdue dates in red)
- Search plus filters by priority, label, due window (overdue, next 7 days, none) and archive
- Archive and restore, **undo** (Ctrl+Z or the toast button) for moves, archiving and deletes
- **Command palette** (Ctrl+K) for every action, view, theme, background, board and card
- Keyboard shortcuts: `N` new card, `/` search, `1` `2` `3` views, `,` settings, `?` help, `Esc` close
- JSON **export and import** of a whole board (`taskforge/v1` format)

**Make it yours** (saved per user on the server, cached locally for an instant first paint)
- 8 polished theme presets (Midnight, Daylight, Nord, Sakura, Ember, Forest, Synthwave, Paper) plus a **custom theme builder** (background, surface, text, muted, accent, light or dark)
- 10 accent colours plus a free colour picker
- 7 bundled fonts (Inter, Manrope, Space Grotesk, Outfit, Fraunces, JetBrains Mono, system); no external font requests
- Density (compact, cozy, roomy) and a corner-radius slider (0 to 28 px)
- Animation level none, subtle or full; the operating system's *reduce motion* setting always wins
- Backgrounds: solid, 6 gradients, animated **aurora**, animated **mesh**, **particles** (canvas), or an **uploaded image** with blur and dim sliders
- Glassmorphism toggle and four card styles (flat, elevated, outlined, glass)
- Language-ready strings: English and Bulgarian ship today, with a test that keeps both dictionaries in sync

**Under the hood**
- **Live sync across tabs and users** over Server-Sent Events; a tab ignores the echoes of its own writes
- **Optimistic concurrency**: every write sends `If-Match: "<version>"`; a stale write gets **412** with the current card, and the UI shows the latest version instead of silently overwriting someone else
- **Accounts**: first-run setup creates the admin, Argon2id password hashing, HttpOnly SameSite=Strict session cookies (only a SHA-256 of the token is stored), per-session CSRF token, login lockout after 5 failures
- Security headers (CSP, `nosniff`, `frame-ancestors 'none'`)
- SQLite through Node's built-in `node:sqlite`, with append-only migrations
- Backend TypeScript runs **directly on Node 24** (native type stripping), so the server needs no build step

## Quick start

```bash
git clone https://github.com/IvanowGG/taskforge.git && cd taskforge
docker compose up -d
# open http://127.0.0.1:3000 and create the admin account
```

## Installation

| Way | Commands |
|---|---|
| Docker Compose (recommended) | `docker compose up -d` (data in the `taskforge-data` volume) |
| Docker image from GHCR | `docker run -d -p 127.0.0.1:3000:3000 -v taskforge-data:/data ghcr.io/ivanowgg/taskforge:latest` |
| From source (Node 24+) | `npm ci && npm run build && npm start` |
| Release archive | download `taskforge-vX.Y.Z.tar.gz` from Releases, then `npm ci --omit=dev && npm start` |

On first visit you see the setup screen. The account you create there is the admin; after that the setup endpoint is closed (409).

## Usage

### Development

```bash
npm ci
npm run dev        # API on :3000 (node --watch) + Vite on :5173 with /api proxied
```

### The API

Every `/api` route except `health`, `setup`, `auth/login` and `auth/me` needs the session cookie; every non-GET request also needs `X-CSRF-Token`. Errors always look like `{"error":{"code","message"}}`.

| Method | Path | Notes |
|---|---|---|
| GET / POST | `/api/setup` | first-run status / create the admin (201, then 409) |
| POST | `/api/auth/login`, `/api/auth/logout` | 401 wrong credentials, 429 + `Retry-After` after 5 failures |
| GET | `/api/auth/me` | user, CSRF token and saved settings |
| PUT | `/api/me/settings` | appearance settings (any JSON object) |
| GET / POST | `/api/boards` | list / create (default columns: To do, In progress, Done) |
| GET / PATCH / DELETE | `/api/boards/:id` | full board with columns and cards |
| GET | `/api/boards/:id/export` | `taskforge/v1` JSON |
| POST | `/api/import` | create a board from an export |
| POST | `/api/boards/:id/columns`, PATCH / DELETE `/api/columns/:id` | the last column cannot be deleted (409) |
| POST | `/api/boards/:id/cards` | `{column_id, title, description?, priority?, due_date?, labels?, checklist?}`; PATCH also takes `assignees` and `reminder_at` |
| GET / PATCH / DELETE | `/api/cards/:id` | `ETag: "<version>"`; send `If-Match` for safe writes |
| GET / POST | `/api/users` | list members / add a member (admin only) |
| GET / POST | `/api/cards/:id/comments` | Markdown comments; DELETE `/api/comments/:id` by the author or an admin |
| GET | `/api/search?q=` | across all boards, `%` and `_` are matched literally |
| GET | `/api/events` | `text/event-stream` of `change` and `reminder` events |

A conflict, for real:

```console
$ curl -X PATCH /api/cards/7 -H 'If-Match: "1"' -d '{"title":"From tab B"}'
HTTP/1.1 412 Precondition Failed
ETag: "2"
{"error":{"code":"precondition_failed","message":"Someone else changed this first"},
 "current":{"id":7,"title":"From tab A","version":2, ...}}
```

The version check and the write are one SQL statement (`UPDATE ... WHERE id = ? AND version IN (...)`), so two server processes on the same database cannot both win; a test proves it with two separate connections.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `3000` | HTTP port |
| `HOST` | `127.0.0.1` (`0.0.0.0` in Docker) | bind address |
| `DATA_DIR` | `./data` (`/data` in Docker) | where `taskforge.db` lives |
| `STATIC_DIR` | `./dist` | built web app to serve |
| `SECURE_COOKIES` | `0` | `1` adds `Secure` to the session cookie (use behind HTTPS) |
| `TRUST_PROXY` | `0` | `1` reads the client IP from `X-Forwarded-For` (only behind a proxy that overwrites it) |
| `TASKFORGE_BIND`, `TASKFORGE_PORT` | `127.0.0.1`, `3000` | compose only: where the container is published (see `.env.example`) |

## Screenshots

| | |
|---|---|
| ![Daylight theme with a soft gradient](docs/screenshots/theme-daylight.png) Daylight + gradient, elevated cards | ![Synthwave theme with particles](docs/screenshots/theme-synthwave.png) Synthwave + particles, Space Grotesk |
| ![Forest theme with animated mesh](docs/screenshots/theme-forest.png) Forest + mesh, Manrope, 22 px radius | ![Sakura theme](docs/screenshots/theme-sakura.png) Sakura + gradient, outlined cards, Outfit |
| ![Nord compact](docs/screenshots/theme-nord-compact.png) Nord, solid, no glass, compact, 6 px radius | ![Settings panel](docs/screenshots/settings-panel.png) Settings panel |
| ![List view](docs/screenshots/list-view.png) List view | ![Calendar view](docs/screenshots/calendar-view.png) Calendar view |
| ![Command palette](docs/screenshots/command-palette.png) Command palette (Ctrl+K) | ![Card detail](docs/screenshots/card-detail.png) Card detail: Markdown, checklist, priority |
| ![First-run setup](docs/screenshots/setup.png) First-run setup | <img src="docs/screenshots/mobile.png" width="260" alt="Mobile layout" /> Mobile (390 px), Ember + mesh |

## Architecture

```
server/src/            Node 24 runs these .ts files directly (type stripping)
  db.ts                node:sqlite + append-only migrations (PRAGMA user_version)
  auth.ts              Argon2id, sessions (SHA-256 of token stored), CSRF, lockout, per-user settings
  service.ts           boards / columns / cards rules, validation, atomic versioned UPDATEs, import/export
  events.ts            SSE hub (also carries due reminders from a 15 s scheduler): heartbeat, session re-check (fail closed), listener cap
  app.ts               Fastify routes, auth + CSRF hook, ETag/If-Match, security headers, SPA fallback
  main.ts              wiring, env config, graceful shutdown
server/test/           Vitest API tests (inject + a real listening server for SSE)
web/src/
  settings.ts          themes, fonts, gradients; settings -> CSS variables (pure, tested)
  api.ts               typed client (If-Match, CSRF, client id)
  filters.ts           filters, fractional positions, label colours
  App.tsx              auth gate, workspace, live sync, undo, shortcuts, palette commands
  components/          Background, KanbanView, ListView, CalendarView, CardModal, SettingsPanel, CommandPalette
scripts/screenshots.ts seeds a demo workspace through the API and captures the README images
```

Live updates carry no card data, only "what changed". The client re-reads the board (debounced), so it can never drift from the database. Writes made by a tab carry its `X-Client-Id`, and that tab skips its own echoes.

## Development and tests

```bash
npm test           # Vitest: 22 API tests + 13 UI/unit tests
npm run lint       # ESLint (typescript-eslint, react-hooks)
npm run typecheck  # tsc for server and web
npm run build      # production web build into dist/
npm run screenshots -- http://127.0.0.1:3077   # with a fresh server running on that port
```

The API tests cover first-run setup, CSRF, the login lockout, per-user settings, CRUD validation (impossible dates such as 2026-02-30, cross-board column moves), LIKE-wildcard escaping in search, export/import round trips, two stale writers (exactly one wins, 412 carries the current card), strong If-Match comparison, atomicity across two database connections, SSE delivery (and silence for failed writes), streams closing when their session ends, member and comment permissions, reminders firing exactly once, and upgrading a v1 database file in place. The UI tests check that every preset theme meets WCAG AA text contrast, the settings to CSS mapping, reduced-motion precedence, filters, the calendar grid, Markdown sanitising, the command palette and the settings panel.

## Roadmap

- File attachments on cards
- Board sharing and per-board permissions (today every member sees every board)
- Drag to reorder columns and boards
- "Done" columns that stop counting their cards as overdue

## License

[MIT](LICENSE) © Ivailo Ivanov
