# Contributing to jeeves-server

## Prerequisites

- Node.js 24.22.2+
- npm 10+
- A `jeeves-core` configuration directory (set via `JEEVES_CONFIG_ROOT` env var, defaults to `J:\config` on the reference install)

## Repository Structure

This is a monorepo with six packages:

```
packages/
  core/             # Endpoint catalog, schemas, error codes, OpenAPI document, config schema, key utilities
  mcp/              # The MCP endpoint's contract: tool set and settings, instructions, guide (skill)
  sdk/              # Typed, browser-safe API client built from the catalog
  service/          # The Fastify server + React SPA client
    client/         # Vite + React client source
    src/            # Server TypeScript source
  openclaw/         # OpenClaw plugin (skills, prompt injection)
  claude/           # Claude plugin templates, generator and hooks
```

## Setup

```bash
git clone https://github.com/karmaniverous/jeeves-server.git
cd jeeves-server
npm install
```

## Development

### Environment Variables

| Variable                | Description                | Default     |
| ----------------------- | -------------------------- | ----------- |
| `JEEVES_WORKSPACE_PATH` | Path to jeeves workspace   | `J:\jeeves` |
| `JEEVES_CONFIG_ROOT`    | Path to jeeves-core config | `J:\config` |

Set these before running the dev server if your paths differ from the defaults.

### Building

From the repo root:

```bash
npm run build        # Builds core + MCP + SDK + server + client (Vite) + plugins
npm run typecheck    # Type-check all packages
npm run lint         # ESLint, every package
npm run format       # Check formatting (npm run format:fix writes it)
npm run knip         # Find unused files, exports and dependencies
npm run verify       # Every local check; CI adds package contents, plugin validation and security scans
npm run verify:repo  # Smoke-test the built server alone (scripts/smoke-test.mts)
npm run sync         # Rewrite the files shared through @karmaniverous/repo-tools
```

### Running the Dev Server

The server requires `jeeves-core` to be initialized before startup. Use `dev-server.ts` (not `server.ts` directly):

```bash
# 1. Build the client first (the dev server serves built Vite assets, not source)
npm run build

# 2. Start the dev server
npx tsx watch packages/service/src/dev-server.ts
```

The dev server runs on port **19340** (prod uses 1934).

> **Why not `npm run dev`?** The workspace `dev` script runs `server.ts` directly, which requires `jeeves-core` to already be initialized. `dev-server.ts` calls `init()` first, then imports `server.ts`.

> **White screen?** If you see a white screen, the client assets are probably not built. Run `npm run build` and restart.

### Client Iteration

There is no standalone Vite dev server. The Fastify server serves the built client assets. For rapid client iteration:

1. Keep the dev server running (`npx tsx watch packages/service/src/dev-server.ts`)
2. In a second terminal: `npx vite build --watch` (from `packages/service/client/`)
3. Refresh the browser after each rebuild

Client tests (`packages/service/client/src/**/*.test.ts`) run in the service package's Vitest (`npm test` in `packages/service`) under happy-dom, with the client's `@/` alias. Hooks and components are rendered with the small harness in `client/src/test/reactHarness.ts` (`renderHook`, `mount`, `settle`), with client modules such as `@/lib/api` mocked. The service's own tests run in Node. Vitest prints console output only for tests that fail.

Behaviour that needs a real browser (layout, scrolling, sticky positioning, `IntersectionObserver`) is tested in `*.browser.test.ts` files, which run in the client's own Vitest (`packages/service/client/vitest.config.ts`, `npm test` in `packages/service/client`, also part of the root `npm test`): headless Chromium through Playwright (`@vitest/browser-playwright`), on the client's Vite setup with its styles loaded (`client/src/test/browserSetup.ts`). The service's Vitest leaves them out. Install the browser once with `npx playwright install chromium`; CI installs it with `--with-deps` before the tests. The service's `exportPdf.chrome.test.ts` prints PDFs with the same Chromium; without it, those tests are skipped with a warning, except in CI, where they fail.

### Port Conflicts

If port 19340 is already in use from a previous crashed process:

```bash
# Windows
netstat -aon | findstr :19340
taskkill /PID <pid> /F

# macOS / Linux
lsof -i :19340
kill -9 <pid>
```

## Dev vs Prod

|  | Dev | Prod |
| --- | --- | --- |
| **Port** | 19340 | 1934 |
| **Entry** | `npx tsx watch packages/service/src/dev-server.ts` | NSSM service (global npm install) |
| **Config** | `<configDir>/jeeves-server/config.json` | Global install `config.json` |
| **Client** | Built via `npm run build` | Built during `npm publish` |

**Never copy config between dev and prod.** Each has its own OAuth credentials, session secrets, and key seeds.

## Branch Naming

Enforced by the lefthook pre-commit hook:

- `bugfix/<name>`
- `feature/<name>`
- `chore/<name>`
- `docs/<name>`
- `hotfix/<name>`
- `ci/<name>`, `perf/<name>`, `refactor/<name>`, `revert/<name>`, `style/<name>`, `test/<name>`
- `release/<semver>`, or `release/<package folder>/<semver>`

## Commit & PR Guidelines

- Conventional commits: `fix:`, `feat:`, `chore:`, `docs:`, etc.
- Include the issue number: `fix: description (#123)`
- Run `npm run verify` before pushing
- PRs target `main`
