# AGENTS.md

These are the standing rules for every agent, human or AI, working in this repository. They cover every task of the **jeeves-server 3.24.0** release and stay until replaced.

3.24.0 does two things, the second built on the first. A pattern in any scope can carry a level, so someone can be given a folder to read and not to change. And an operator can make a web page an app of the site, with a menu entry, the site's header around it, and access of its own. Two small fixes come first: undo no longer erases a change that someone else made, and a task checkbox that wasn't saved goes back. Its packages, with the versions the last release left them at:

- core 0.12.0
- service 3.23.0
- SDK 0.9.0
- `@karmaniverous/jeeves-server-mcp` 0.7.0
- the OpenClaw plugin 0.23.0
- `@karmaniverous/jeeves-server-ui` (`packages/ui`), new with UI1

`@karmaniverous/jeeves-server-claude` (`packages/claude`) isn't part of it.

The work ships as six PRs into `main`, **strictly one at a time**: a PR starts only after the one before it is merged, on its own branch from an up-to-date `main`. The owner merges each one. The row ids are the Dev Plan's.

1. **FX1** (`packages/core/src/catalog/`, block editing in `packages/service/src/`, undo, checkboxes and block editing in `packages/service/client/`): the two small fixes. It also updates this file, and tests three older issues.
2. **LV1** (`packages/core/`, `packages/service/`, `packages/mcp/`, `packages/openclaw/`): levels in scopes, and the site's controls that follow them.
3. **UI1** (`packages/ui/`, `packages/service/client/`): the site's basic components and colours become a package. The site looks the same.
4. **AP1** (`packages/core/`, `packages/service/src/`): apps in the server, with a page from a folder or from an installed npm package.
5. **AP2** (`packages/service/client/`, `packages/sdk/`, `examples/app/`): apps in the site and the SDK, and an example app.
6. **AP3** (`packages/core/`, `packages/service/`): public apps, open without signing in.

The owner then pre-releases every package, acceptance runs on the pre-release, and the release follows. Nothing is released between AP1 and AP2.

These hold in every one of them:

- **A config without the new settings behaves as in 3.23.0.** No upgrade takes access away or gives it without a change of the config. One thing is refused that was accepted: a `scopes` list that mixes scope names and paths, which lost the paths ([#453](https://github.com/karmaniverous/jeeves-server/issues/453)).
- **What someone may do is decided by the server,** by the real path as well as by the address. The site only hides what would be refused.
- **A change never overwrites a version the person hasn't seen.** It is refused, and the person is shown why.
- **The version on `main` stays 3.23.0** until the release.

Each PR is opened as a draft when its task starts. Its gates, the `jeeves-pull-requests` finishing passes and an independent review of its diff are completed in that PR before it is marked ready. A PR that outgrows one context window is split at a commit boundary. Branch names follow the commit hook (`feature/…`, `bugfix/…`, `chore/…`, `docs/…`) and carry no number the hook would take for an issue; a Claude cloud thread pushes its branch under that same name, not to the `claude/…` branch it is given. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup and conventions; these rules sit on top of it.

## Source of truth

- The product spec on the Jeeves server is the source of truth: `jeeves-server-v3.24.0.md` and the two decision logs, `jeeves-server-decisions.md` and `jeeves-server-claude-decisions.md` (the Claude plugin's, closed: new decisions go in the server's). The Dev Plan of `jeeves-server-v3.24.0.md` is the plan of record for these PRs, and each PR has a plan of its own with the details, linked there. Do only the task of your row, inside the footprint its Waves table gives; a change needed outside it is reported.
- The spec's Scope, Requirements, Design and choices are locked, and the decisions in it are fixed, the owner's and those of whoever manages the build. Never reverse one in code, and don't edit the spec from a PR. If the code contradicts the spec, or a decision looks wrong, stop and report it.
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
- **Never** add `eslint-disable`, `@ts-ignore`/`@ts-expect-error` or lint `ignores`, and never turn a lint, typecheck or knip rule off, tests included. Fix the code. The single exception is test-only: one line may carry `eslint-disable-next-line <rule> -- <why>` when the test genuinely can't be written another way. Every such line is listed in the PR description.
- No test is skipped silently. A skip is explicit in code (`it.skipIf(...)`, with a comment giving the reason) and named in the PR description.

## Tests and design

- A change ships with the tests it needs under [Tests](#tests) below, and no others: each names its harm and the bug it catches in its `meta`, and `justifyTests` in `eslint.config.ts` refuses one that doesn't. Put that bug in the code once and see the test fail.
- Starting from the code you touched, review the diff for SOLID and DRY: one responsibility per module, shared logic in one place, files under 300 lines.
- Schema-first: Zod schemas are the source of truth, and types come from `z.infer<>`.
- Content (skills, guides, agent and instruction text) lives in `.md` files, never in TypeScript.
- **Contracts:** `@karmaniverous/jeeves-server-claude/contracts` imports `zod` alone. Its shared fixtures are `@karmaniverous/jeeves-server-claude/contracts/fixtures`. The service and jeeves-scripts-core test against the same fixtures (server Decision 183).
- New dependencies go in at their latest version and are listed in the PR description.
- `packages/claude/test/e2e/` will hold the on-demand local-stack script (Qdrant, jeeves-watcher with its mock embedding provider, one or two servers from the branch on a fixture folder). It runs outside CI and the npm pack, and the PR that adds it makes knip ignore it (server Decision 186).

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

## Tests

How this repository decides which tests to have. The [guide](https://github.com/karmaniverous/repo-tools/blob/main/guides/tests.md) has examples.

- A bug that another part of `npm run verify` catches needs no test. Where a stricter type or a schema could catch a whole kind of bug, make it instead of tests; where a lint rule could, propose the rule.
- Give the reason for every test: the harm it prevents, one of those under a "Harms" heading in this file, and the bug it catches, in one concrete sentence. If `eslint.config.ts` sets `justifyTests`, they go in the test's `meta`, or in that of a `describe` around it, as `harm` and `catches`. Otherwise they go in the pull request.
- If no harm fits and it is unclear whether we would mind the bug, look under "Harms we accept" in this file, then ask a person. Write the answer down in this file, outside this block, so that nobody is asked again. A yes goes under `## Harms`, in the form used below, with the bug that prompted it. A no goes under `## Harms we accept`.
- Add a harm, or a lint rule in `eslint.config.ts`, only after a person's yes, and list it separately in the pull request. A comment beside the rule says what happened that made it necessary.
- When several repositories have added the same harm or rule, propose moving it into `repo-tools`, for a person to approve as well. Propose removing one that hasn't earned its place.

### Harms

What goes wrong for someone if the bug ships:

- `access`: someone gets at what they shouldn't.
- `broken-upgrade`: a working installation stops working after an update.
- `data-loss`: data is lost, overwritten or damaged.
- `money`: something costs money that it shouldn't.
- `outage`: a running system stops working, for a reason other than an update.
- `secrets`: a password, key or token gets out.
- `silent-failure`: something doesn't work, and nothing says so.
- `unwanted-run`: something runs twice, or runs when it was switched off, such as a mail that goes out again. If all the extra run does is cost money, it is `money`.

<!-- repo-tools: managed block end -->
