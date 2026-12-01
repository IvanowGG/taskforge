# Changelog

All notable changes to this project are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses [Semantic Versioning](https://semver.org/).

## [1.1.0] - 2026-12-01

### Added
- Card assignees with avatars on the board and a picker in the card detail.
- Markdown comments on cards (authors and admins can delete them), updated live in other tabs.
- Due reminders: a server scheduler marks each due reminder as sent in one statement and pushes it over SSE,
  shown as a toast and, when allowed, a browser notification to the assignees.
- Members section in the settings panel; admins can add members.
- Database migration 2 (comments table, assignee and reminder columns), tested against a v1 database file.

## [1.0.0] - 2026-12-01

### Added
- Remake of the earlier `taskboard` project as a TypeScript Fastify API and a React 19 + Vite interface.
- Multiple boards, columns and cards with drag and drop (dnd-kit) and fractional positions.
- Cards with Markdown descriptions, checklists, labels, priorities and due dates; archive and restore.
- Kanban, list and calendar views; search and filters; undo; JSON export and import.
- Command palette (Ctrl+K) and keyboard shortcuts.
- Appearance settings saved per user: 8 theme presets and a custom theme builder, accents, 7 fonts, density,
  corner radius, animation level (respects reduced motion), solid / gradient / aurora / mesh / particles / image
  backgrounds with blur and dim, glass toggle, 4 card styles, English and Bulgarian strings.
- Optimistic concurrency with ETag / If-Match and 412 responses carrying the current card.
- Live sync across tabs and users over Server-Sent Events.
- First-run admin setup, Argon2id passwords, HttpOnly session cookies, CSRF tokens, login lockout, security headers.
- Docker image (non-root, read-only root filesystem, health check) and compose file.
- Vitest suites for the API (including concurrency conflicts and SSE) and UI components; CI and release workflows.

[1.1.0]: https://github.com/IvanowGG/taskforge/compare/v1.0.0...v1.1.0
[1.0.0]: https://github.com/IvanowGG/taskforge/releases/tag/v1.0.0
