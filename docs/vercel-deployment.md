# Vercel deployment (Phase 6)

Phasercraft's frontend is a Vite **static build** (`npm run build` → `dist/`) deployed to
Vercel's free hobby tier. It replaced GitHub Pages, retired in #767.

## What's config-as-code (already in the repo)

- **`vercel.json`** — pins `framework: vite`, `buildCommand: npm run build`, and
  `outputDirectory: dist`. Because these live in the repo, the only dashboard work is
  connecting the repo and setting env vars.

## One-time maintainer steps (Vercel dashboard)

These need the Vercel account and can't be done from the repo:

1. **Import the repo** — Vercel → Add New → Project → import `chriskinch/phasercraft`.
   Framework/build/output are picked up from `vercel.json`; no overrides needed.
2. **Production branch** — confirm it's `main` (Project → Settings → Git).
3. **Environment variable** `VITE_ARMORY_URL` (Project → Settings → Environment Variables):
    - Set to `/api/armory` for both **Preview** and **Production** (a same-origin path to the
      armory Vercel Functions). Leave it unset and the shop shows its graceful "merchant
      unavailable" state. It is read at **build time** (Vite inlines `import.meta.env`), so
      changing it requires a redeploy.
4. **Confirm production** — after the first deploy, check `phasercraft.vercel.app` loads and
   the game plays (boot → save picker → character select → run).

## Notes

- **Node.js:** `package.json` pins `engines.node` to `24.x`, matching `.nvmrc` and
  CI. Vercel uses this over its dashboard setting and stays on Node 24 as new majors ship.
- **Base path:** Vite's `base` is `/` (served from the domain root).
- **No SPA rewrites** are needed: the app is a single `index.html` with no client-side
  routing.
- **Bundle warning budget:** `vite.config.ts` sets `chunkSizeWarningLimit: 2000` kB.
  The already lazy-loaded Phaser game chunk is about 1.6 MB minified; this allows
  headroom while retaining warnings for growth. It changes diagnostics, not bundle size.
