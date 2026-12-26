# AGENTS.md

These are the standing rules for every agent, human or AI, working in this repository. They cover every task of the **jeeves-server 3.22.0** release and stay until replaced.

3.22.0 renames the MCP page to the Connect page, opens MCP to everything a person's own scopes allow, loads config changes without a restart, lets print styles print running headers, and builds and serves the `jeeves-admin` plugin. Its packages and versions:

- service 3.22.0
- core 0.11.0
- `@karmaniverous/jeeves-server-claude` (`packages/claude`) 0.5.0
- SDK 0.8.0
- `@karmaniverous/jeeves-server-mcp` 0.6.0
- the OpenClaw plugin 0.22.0 (dependency ranges only)

The branch base is `main` at `8721bdc` (service 3.21.0), or `main` as each PR merges.

The work ships as seven PRs into `main`, in waves. A wave starts when the PRs it depends on have merged, each PR on its own branch from an up-to-date `main`. The owner merges each one. The row ids are the Dev Plan's.

- **Wave 1, CN1**: the Connect page (issue #413) and wide Markdown tables (issue #407). The first commits update this file, re-record the wire baseline and start `migrating-to-3.22.md`.
- **Wave 2, MC1**: what MCP may reach. The MCP fence and `mcp.scopes` go.
- **Wave 2, JA1** (`packages/claude` and the shared shapes): `generateAdmin()`, the `jeeves-admin` plugin and its hooks. It runs beside MC1; if both regenerate `openapi.json` and `api-reference.md`, JA1 rebases after MC1 and generates them again. It also waits for JA0, the delivery test, which has no PR.
- **Wave 3, CF1**: config writes and reloads (issue #402), after MC1.
- **Wave 3, PS1**: running headers and footers in PDFs (issue #418), beside CF1. Both add to `setup.md` and `migrating-to-3.22.md`: whichever merges second takes `main` in first.
- **Wave 4, JA2**: core and service build, serve and announce `jeeves-admin`, after JA1 and CF1.
- **Before the release, DL1**: an MCP key downloads raw files and exports (Decision 231), and `downloadLink` signs links to exports (Decision 232): the routes, the Claude plugin's fetch guard, the `jeeves-corpus-gateway` skill and the guides.

The owner then pre-releases every package, acceptance runs on the pre-release, and the release follows.

Each PR is opened as a draft when its task starts. Its gates, the `jeeves-pull-requests` finishing passes and an independent review of its diff are completed in that PR before it is marked ready. A PR that outgrows one context window is split at a commit boundary. Branch names follow the commit hook (`feature/…`, `bugfix/…`, `chore/…`, `docs/…`) and carry no number the hook would take for an issue; a Claude cloud thread pushes its branch under that same name, not to the `claude/…` branch it is given. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup and conventions; these rules sit on top of it.

## Source of truth

- The product spec on the Jeeves server is the source of truth: `jeeves-server-v3.22.0.md` and the two decision logs, `jeeves-server-decisions.md` and `jeeves-server-claude-decisions.md` (the Claude plugin's, closed: new decisions go in the server's). The Dev Plan of `jeeves-server-v3.22.0.md` is the plan of record for these PRs. Do only the task of your row, inside the footprint its Waves table gives; a change needed outside it is reported.
- Owner decisions in the spec are fixed. Never reverse one in code, and don't edit the spec from a PR. If the code contradicts the spec, or a decision looks wrong, stop and report it.
- Build only on released `@karmaniverous/jeeves`. If a design detail needs a jeeves change, stop and report it.

## Gates (before every push)

Every gate must pass with **zero errors and zero warnings**, at the repo root **and** from each package you touched (`packages/claude`, `packages/core`, `packages/mcp`, `packages/sdk`, `packages/service`, `packages/openclaw`, `packages/service/client`):

```bash
npm run build
npm run verify
```

- `npm run verify` at the root runs every package's own `verify`, then the docs build and `verify:repo`, the smoke test of the built server (`scripts/smoke-test.mts`). In a package, it covers that package alone.
- The web client's browser tests and the service's PDF test (`exportPdf.chrome.test.ts`) need Chromium: `npx playwright install chromium`, once. Without it the PDF test is skipped with a warning, so install it before you rely on a green run; in CI it fails.
- For `packages/claude`, `claude plugin validate --strict` on a generated sample plugin also runs. CI installs Claude Code (`@anthropic-ai/claude-code`, latest) for it on Linux.
- CI must be green on the pushed head.
- **Never** add `eslint-disable`, `@ts-ignore`/`@ts-expect-error` or lint `ignores`, and never turn a lint, typecheck, knip or coverage rule off, tests included. Fix the code. The single exception is test-only: one line may carry `eslint-disable-next-line <rule> -- <why>` when the test genuinely can't be written another way. Every such line is listed in the PR description.
- No test is skipped silently. A skip is explicit in code (`it.skipIf(...)`, with a comment giving the reason) and named in the PR description.

## Tests and design

- Every behaviour change ships with tests that fail without it. No trivial tests (asserting a constant, a mock or a type).
- Starting from the code you touched, review the diff for SOLID and DRY: one responsibility per module, shared logic in one place, files under 300 lines. Check the coverage of every touched file (it must not fall), and run a mutation check on new logic (break it, see a test fail, restore it).
- Schema-first: Zod schemas are the source of truth, and types come from `z.infer<>`.
- Content (skills, guides, agent and instruction text) lives in `.md` files, never in TypeScript.
- **Contracts:** `@karmaniverous/jeeves-server-claude/contracts` imports `zod` alone. Its shared fixtures are `@karmaniverous/jeeves-server-claude/contracts/fixtures`. The service and jeeves-scripts-core test against the same fixtures (server Decision 183).
- New dependencies go in at their latest version and are listed in the PR description.
- `packages/claude/test/e2e/` will hold the on-demand local-stack script (Qdrant, jeeves-watcher with its mock embedding provider, one or two servers from the branch on a fixture folder). It runs outside CI and the npm pack, and the PR that adds it makes knip and coverage ignore it (server Decision 186).

## Wire baseline

- `packages/service/src/test/wire/wire-baseline.json` is re-recorded from 3.21.0 in CN1's first commits, before any reply changes. **Never edit it after that.** A reply that changes is either listed in `packages/service/src/test/wire/departures*.ts` (with what the base sent and the decision that allows it) or a regression to fix. A setting added to the config needs no entry (`showsConfig` in [CONTRIBUTING.md](CONTRIBUTING.md)).
- Every departure is also named in `packages/service/guides/migrating-to-3.22.md`; a test enforces it.

## Docs

- Keep READMEs, guides (`packages/*/guides/`), `CONTRIBUTING.md` and the published skills in sync with the code in the same task, in the repo's own pattern.
- Never edit a `CHANGELOG.md`: release tooling regenerates it.

## Git and PRs

- Conventional Commits. Commit in logical steps and **push after every commit**.
- Immediately before **every** push, check the task branch's PRs (`gh api 'repos/karmaniverous/jeeves-server/pulls?head=karmaniverous:<branch>&state=all'`). Push only if there is no PR or the newest one is open. If it is merged or closed, stop and report.
- **No version bumps.** Never change a package's `version` or the ranges between workspace packages, and never change release configuration beyond what the task asks. Releases, merges, tags and publishing are the owner's.

<!-- repo-tools: managed block start (do not edit) -->

## Shared gates

`npm run verify` is the one definition of green: run it before every push. It checks the synced files, formatting, lint, types and unused code, then tests and builds, and in a repository with workspaces runs each package's own `verify`. The scripts in `package.json` show exactly what it runs. Add this repository's own gates in `verify:repo`.

Every gate passes with zero errors and zero warnings. Never weaken a gate to pass it: fix the code. CI runs the commands that the repository's CI workflow lists.

Synced files are written by `npm run sync`. Edit only the lines outside a managed block; change shared content in `repo-tools` itself.

<!-- repo-tools: managed block end -->
