# AGENTS.md

These are the standing rules for every agent, human or AI, working in this repository. They cover every task of the **jeeves-server 3.20.0** release and stay until replaced.

3.20.0 is the Claude plugin's server work. Its packages and versions:

- service 3.20.0
- core 0.9.0
- `@karmaniverous/jeeves-server-mcp` 0.4.0
- SDK 0.6.0
- the OpenClaw plugin 0.20.0 (dependency ranges only)
- the new `@karmaniverous/jeeves-server-claude` (`packages/claude`) 0.1.0, on its own version line

The branch base is `main` at `1c1dc1e` (service 3.19.0, OpenClaw plugin 0.19.0), or `main` as each PR merges.

The work ships as PRs into `main`, strictly in this order, each on its own branch from an up-to-date `main`. The owner merges each one before the next branches. The row ids are the Dev Plan's.

- **S1** (`packages/claude`): the scaffold, the contracts, the generator, the skills and the researcher. It may split at the contracts: S1a (scaffold and contracts), then S1b (generator, skills, researcher and static files). After S1 (or S1a) merges, the owner publishes a pre-release of `@karmaniverous/jeeves-server-claude`.
- **S2**: `/event` identity, insider routes and `server_record`. The first commit re-records the wire baseline; the second moves every package to the current `@karmaniverous/jeeves` range.
- **S2c**: trusted paths for raw active content (`raw.trustedPaths`, issue #378, Decision 187). Independent of S2-S4, so it may branch and merge beside them; it lands before the pre-release after S3.
- **S3**: the `claude` config block, the MCP text, and plugin generation and serving. After S3, the owner pre-releases the service and its libraries.
- **S4**: the dashboard.
- **S5** (`packages/claude`): the hook foundation, grounding and guards.
- **S6** (`packages/claude`): the transcript hooks.
- **S7, S8**: only if the distribution or end-to-end checks find something.

Each PR is opened as a draft when its task starts. Its gates, the `jeeves-pull-requests` finishing passes and an independent review of its diff are completed in that PR before it is marked ready. A PR that outgrows one context window is split at a commit boundary. Branch names follow the commit hook (`feature/…`, `bugfix/…`, `chore/…`, `docs/…`) and carry no number the hook would take for an issue. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup and conventions; these rules sit on top of it.

## Source of truth

- The product spec on the Jeeves server is the source of truth: the jeeves-server spec's `jeeves-server-v3.20.0.md` and its decision log, and the Claude plugin spec (`jeeves-claude/spec.md`). The Claude plugin spec's Dev Plan is the plan of record for these PRs. Do only the task of your row.
- Owner decisions in the spec are fixed. Never reverse one in code, and don't edit the spec from a PR. If the code contradicts the spec, or a decision looks wrong, stop and report it.
- Build only on released `@karmaniverous/jeeves`. If a design detail needs a jeeves change, stop and report it.

## Gates (before every push)

Every gate must pass with **zero errors and zero warnings**, at the repo root **and** from each package you touched (`packages/claude`, `packages/core`, `packages/mcp`, `packages/sdk`, `packages/service`, `packages/openclaw`, `packages/service/client`):

```bash
npm run build
npm run verify
```

- `npm run verify` at the root runs every package's own `verify`, then the docs build and `verify:repo`, the smoke test of the built server (`scripts/smoke-test.mts`). In a package, it covers that package alone.
- The web client's browser tests need Chromium: `npx playwright install chromium`, once.

- For `packages/claude`, `claude plugin validate --strict` on a generated sample plugin also runs, once the generator exists (S1b on). CI installs Claude Code (`@anthropic-ai/claude-code`, latest) for it on Linux.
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

- `packages/service/src/test/wire/wire-baseline.json` is re-recorded from 3.19.0 in S2's first commit, before any other change. **Never edit it after that commit.** A reply that changes is either listed in `packages/service/src/test/wire/departures*.ts` (with what the base sent and the decision that allows it) or a regression to fix.
- Every departure is also named in `packages/service/guides/migrating-to-3.20.md`; a test enforces it. 3.20.0 is additive: with no `claude` block, no plugin package installed and no insider routes, it answers as 3.19.0 did.

## Docs

- Keep READMEs, guides (`packages/*/guides/`), `CONTRIBUTING.md` and the published skills in sync with the code in the same task, in the repo's own pattern.
- Never edit a `CHANGELOG.md`: release tooling regenerates it.

## Git and PRs

- Conventional Commits. Commit in logical steps and **push after every commit**.
- Immediately before **every** push, check the task branch's PRs (`gh api 'repos/karmaniverous/jeeves-server/pulls?head=karmaniverous:<branch>&state=all'`). Push only if there is no PR or the newest one is open. If it is merged or closed, stop and report.
- **No version bumps.** Never change a package's `version` or the ranges between workspace packages, and never change release configuration beyond what the task asks. Releases, merges, tags and publishing are the owner's. The new package starts at `0.0.0` for its first release to set.
- The changes 3.20.0 allows to the ranges between workspace packages are these two (server Decision 177):
  - the service's optional peer dependency on `@karmaniverous/jeeves-server-claude`, range `>=0.1.0-0` (no upper bound, owner 2026-12-15; 3.20.0 shipped `<0.2.0`);
  - the service's workspace devDependency on it, for the fixtures.

<!-- repo-tools: managed block start (do not edit) -->

## Shared gates

`npm run verify` is the one definition of green: run it before every push. It checks the synced files, formatting, lint, types and unused code, then tests and builds, and in a repository with workspaces runs each package's own `verify`. The scripts in `package.json` show exactly what it runs. Add this repository's own gates in `verify:repo`.

Every gate passes with zero errors and zero warnings. Never weaken a gate to pass it: fix the code. CI runs the commands that the repository's CI workflow lists.

Synced files are written by `npm run sync`. Edit only the lines outside a managed block; change shared content in `repo-tools` itself.

<!-- repo-tools: managed block end -->
