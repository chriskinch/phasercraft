# Agent workflow

Branch and worktree mechanics. Workflow rules live in [`AGENTS.md`](../AGENTS.md).

- **Branch names:** `<type>/<2–4-word-description>` in kebab-case, e.g.
  `feat/player-shield`, `fix/loot-cleanup`. Types: `feat`, `fix`, `refactor`,
  `test`, `chore`, `docs`, `perf`, `ci`.
- **Worktrees:** branch from `origin/main`; keep checkouts outside the repo or in a
  gitignored directory.
    - Copy required local env files in and run `graphify update .` before querying.
    - If `node_modules` is symlinked from the main checkout, a branch changing
      `package.json`/lockfile must replace the symlink with its own `npm ci`.
    - Rename the auto `worktree-<name>` branch to `<type>/<desc>` before pushing
      (`git branch -m`).
- **Ports collide across worktrees:** Vite falls back from :8080 to the next free
  port (read its log); e2e/perf reuse any server on :3000/:3100 and would test
  another worktree's build — set a unique `PLAYWRIGHT_PORT` / `PERF_PORT`.
