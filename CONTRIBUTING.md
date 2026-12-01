# Contributing

Thanks for helping out!

1. Use Node 24 or newer, then `npm ci`.
2. `npm run dev` starts the API (port 3000) and the Vite dev server (port 5173).
3. Before opening a pull request, run `npm run lint`, `npm run typecheck` and `npm test`.
4. Use [Conventional Commits](https://www.conventionalcommits.org/) (`feat:`, `fix:`, `docs:` ...).
5. Database changes go into a **new** entry at the end of `MIGRATIONS` in `server/src/db.ts`; never edit one that has shipped.
6. New UI text goes into both dictionaries in `web/src/i18n.ts` (a test checks they have the same keys).
