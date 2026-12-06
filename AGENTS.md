# AGENTS.md

Standing rules for every agent (human or AI) working in this repository. They apply to every task of the jeeves-server 3.18.0 release (Version C: service 3.18.0, core 0.7.0, SDK 0.4.0 and `@karmaniverous/jeeves-server-mcp` 0.2.0; the OpenClaw plugin only if something it ships changes) and stay until replaced. The branch base is `main` at `981f6a8` (3.17.0 plus #357, Dev Plan row C1). The code ships in three PRs into `main`, strictly in that order, each on its own branch from an up-to-date `main`, each merged by the owner before the next branches:

- **C2** (`feature/c2-write-path`): the write path. One helper for every whole-file write, the lock on the real path, the orphan sweep, the events `file_written` and `file_block_edited`. It changes no route, field or status code. **Merged** as #361 (`3347eed`).
- **C3** (`feature/c3-file-edit`): first, in a commit of its own, Dev Plan row C6 (Decision 118): temporary siblings (`.<name>.jeeves-tmp-<hex>`) are unreachable for every caller on every route and left out of listings. Then the text-file ceiling, `fileContent` partial reads and `find`, and `fileEdit` (`server_file_edit`). **Merged** as #363 (`1eee211`).
- **C4** (`feature/c4-uploads`): upload replace and upload links (`server_upload_link`), and Dev Plan row C7 (Decision 121): `fileEdit` takes at most 100 edits. A session that may push only to a branch of another name commits on `feature/c4-uploads` locally (the commit hook checks the name) and pushes it to that branch.

Each PR is opened as a draft when its task starts; the task's step gate and an independent review of its diff are completed in that PR before it is marked ready. Implementation and review happen in Claude Code, with the spec read over the server's MCP; after each merge Jeeves reads the PR and the merged code, records its findings in the spec and ticks the row (Decision 121, superseding Decision 116). A PR that outgrows one context window is split at a commit boundary. Branch names carry no number the commit hook would take for an issue. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup and conventions; these rules sit on top of it.

## Source of truth

- The product spec on the Jeeves server (`spec/` of the jeeves-server project: `index.md`, the Current Version documents and the `next-*.md` Next Version design) is the source of truth. Its Dev Plan (Version C) says which task you are doing; do only that task.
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

- `packages/service/src/test/wire/wire-baseline.json` records what the branch base (`main` at `981f6a8`, service 3.17.0 plus #357) sends for every route, re-recorded in C2's first commit before any other change. **Never edit it after that commit.** A reply that changes is either listed in `packages/service/src/test/wire/departures*.ts` (with what the base sent and the decision that allows it) or a regression to fix. The 3.17 departures are gone with the 3.16.1 baseline they departed from.
- Every departure is also named in `packages/service/guides/migrating-to-3.18.md`; a test enforces it. Version C is additive, with one exception: C2 changes no reply at all, and C3 and C4 add catalog entries, optional request fields and the reply fields those ask for, so a request that worked in 3.17.0 answers as it did, unless it names a temporary sibling. Row C6 (Decision 118) changes those replies on purpose (404 for one as a target, 400 for one as a new name, none in a listing); no recorded scenario names one, so they are no baseline departures, and the guide's Changed replies section describes them by case. The file-system differences of the write path (Decisions 104, 114) and the new event kinds are not wire departures; the migration guide describes them.

## Docs

- Keep READMEs, guides (`packages/*/guides/`), `CONTRIBUTING.md` and the published skill in sync with the code in the same task, in the repo's own pattern.
- Never edit a `CHANGELOG.md`: release-it regenerates it.

## Git and PRs

- Conventional Commits. Commit in logical steps and **push after every commit**.
- Immediately before **every** push: `gh pr list --head <task branch> --repo karmaniverous/jeeves-server --state all --json number,state`. Push only if there is no PR or the newest one is `OPEN`; if it is `MERGED` or `CLOSED`, stop and report.
- **No version bumps**: never change a package's `version` or the ranges between workspace packages, and never change release configuration beyond what the task asks. Releases, merges, tags and publishing are the owner's.
- GitHub writes use the bot identity only (`gh api user --jq .login` before any write).
