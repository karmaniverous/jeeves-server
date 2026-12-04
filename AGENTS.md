# AGENTS.md

Standing rules for every agent (human or AI) working in this repository. They apply to every task of the jeeves-server 3.17.0 release (Version A: service 3.17.0, plugin 0.17.0, core 0.6.0, SDK 0.3.0, and `@karmaniverous/jeeves-server-mcp` 0.1.0, released after core and before the service: core → mcp and SDK → service → plugin; Dev Plan row T16d) and stay until replaced. T1–T6 shipped on `feature/3-17-0` as one PR (#327, merged). From T7 on, each dev-plan task gets its own branch from an up-to-date `main` (`feature/3-17-0-t<N>`; the naming hook refuses dots) and its own PR into `main`, opened as a draft when the task starts; the task's step gate and an independent review of its diff are completed in that PR before it is marked ready, and the owner merges it before the next task branches (Dev Plan row T6c). The remaining code ships in three PRs, **T27** (`/mcp`), **T28** (MCP key routes and page) and **T29** (SDK, plugin, consumer config, redaction, CLI and docs), plus **T30** only if T21 or T22 find something (Decision 84): each on its own branch from an up-to-date `main` (`feature/3-17-0-t27`, `feature/3-17-0-t28`, `feature/3-17-0-t29`, `feature/3-17-0-t30`) under the same rules, strictly in that order, each merged by the owner before the next branches; a PR that outgrows one context window is split at a commit boundary. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup and conventions; these rules sit on top of it.

## Source of truth

- The product spec on the Jeeves server (`spec/` of the jeeves-server project: `index.md`, the Current Version documents and the `next-*.md` Next Version design) is the source of truth. Its Dev Plan says which task you are doing; do only that task.
- Owner decisions in the spec are fixed. Never reverse one in code. Don't edit the spec from a PR. If the code contradicts the spec, or a decision looks wrong, stop and report it.
- Build only on released `@karmaniverous/jeeves`. If a design detail needs a jeeves change, stop and report it.

## Gates (before every push)

Every gate must pass with **zero errors and zero warnings**, at the repo root **and** from each package you touched (`packages/core`, `packages/mcp`, `packages/sdk`, `packages/service`, `packages/openclaw`, `packages/service/client`):

```bash
npm run build
npm run typecheck
npm run lint
npm test
npm run knip
npm run docs        # repo root only
```

- CI must be green on the pushed head.
- **Never** add `eslint-disable`, `@ts-ignore`/`@ts-expect-error`, lint `ignores`, or turn a lint, typecheck, knip or coverage rule off, for tests too. Fix the code. The single exception is test-only: one line may carry `eslint-disable-next-line <rule> -- <why>` when the test genuinely can't be written another way, and every such line is listed in the PR description.
- No test is skipped silently: a skip is explicit in code (`it.skipIf(...)` with a comment giving the reason) and named in the PR description.

## Tests and design

- Every behaviour change ships with tests that fail without it. No trivial tests (asserting a constant, a mock or a type).
- Starting from the code you touched: review the diff for SOLID and DRY (one responsibility per module, shared logic in one place, files under 300 lines), check coverage of every touched file (it must not fall) and run a mutation check on new logic (break it, see a test fail, restore).
- Schema-first: Zod schemas are the source of truth, types come from `z.infer<>`.
- New dependencies at their latest version; list them in the PR description.

## Wire baseline

- `packages/service/src/test/wire/wire-baseline.json` records what the branch base (`main` at `5d4bed4`, service 3.16.1) sends for every route, re-recorded in T1 before any other change. **Never edit it after T1.** A reply that changes is either listed in `packages/service/src/test/wire/departures*.ts` (with what the base sent and the decision that allows it) or a regression to fix.
- Every departure is also named in `packages/service/guides/migrating-to-3.17.md`; a test enforces it. Version A is additive (Decision 49): the only allowed departures are the rendering changes of the content-safety work (the Decision 45 exception), fixes that turn a plainly wrong result into an error, and the other reply changes the spec's Non-breaking table approves (Decision 70): the corrected capability lists (`/status` export lists and link-info's `tar`, #283 and #294), block edits that keep line endings and count only rendered checkboxes (#286), links in a document under a plain share that keep its key (#299), the OAuth callback page titled with the server's branding name (#294), `authStatus`'s `isAdmin` (#298, Decision 74), the `sha256` that text replies of `fileContent` and `fileWrite` replies carry (Decision 78), the 3.17 settings in the running config that `GET /config` and a config apply report, without `eventsLog` (next-api.md Config keys, Decisions 53 and 87), and `fileWrite`'s browse path in place of its file system path (Decision 89).

## Docs

- Keep READMEs, guides (`packages/*/guides/`), `CONTRIBUTING.md` and the published skill in sync with the code in the same task, in the repo's own pattern.
- Never edit a `CHANGELOG.md`: release-it regenerates it.

## Git and PRs

- Conventional Commits. Commit in logical steps and **push after every commit**.
- Immediately before **every** push: `gh pr list --head <task branch> --repo karmaniverous/jeeves-server --state all --json number,state`. Push only if there is no PR or the newest one is `OPEN`; if it is `MERGED` or `CLOSED`, stop and report.
- **No version bumps**: never change a package's `version` or the ranges between workspace packages, and never change release configuration beyond what the task asks. Releases, merges, tags and publishing are the owner's.
- GitHub writes use the bot identity only (`gh api user --jq .login` before any write).
