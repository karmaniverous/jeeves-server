# AGENTS.md

These are the standing rules for every agent, human or AI, working in this repository. They cover every task of the **jeeves-server 3.23.0** release and stay until replaced.

3.23.0 keeps transcripts under each person's own sign-in. Claude asks people first, through the new tool `server_sharing`; only the conversation is sent, to one instance at most; and the plugin's hooks send it with a short-lived pass instead of a key, or, where a network shuts the hooks off or they fail, through the person's connector. It also has the log rotation of PR 434 and the Node 24 of PR 433, both merged. Its packages, with the versions the last release left them at:

- service 3.22.1
- core 0.11.0
- `@karmaniverous/jeeves-server-claude` (`packages/claude`) 0.6.0
- SDK 0.8.0
- `@karmaniverous/jeeves-server-mcp` 0.6.0
- the OpenClaw plugin 0.22.0

The branch base is `main` at `2f0267dd`, or `main` as each PR merges.

The work ships as nine PRs into `main`, in waves. A wave starts when the PRs it depends on have merged, each PR on its own branch from an up-to-date `main`. The owner merges each one. The row ids are the Dev Plan's.

- **CT1** (`packages/claude/src/contracts/`): the shared shapes for asking, the ticket, the pass and the answer to a send, and the function that picks the conversation. It also updates this file.
- **SV1** (`packages/core/src/`, `packages/service/src/` without the client, the changed replies in `migrating-to-3.23.md`), after CT1: the catalog entries with their routes, since an entry without a route doesn't build; tickets and passes; the sharing settings; the `/event` rule. Its first commits re-recorded the wire baseline, which is gone since.
- **PL1** (`packages/claude/src/hooks/`, `content/hooks/`, and in `src/contracts/` the state file and the file the instances' plugins share), after CT1 and beside SV1: the plugin asks.
- **PL2** (`packages/claude/src/`), after PL1 and SV1: the plugin sends with a pass, and only the conversation.
- **CP1** (`packages/service/client/` without _Cloud environments_, `packages/service/guides/`), after SV1 and beside PL2: the Connect page and the operator's guides.
- **GD1**, after PL2 and CP1: nobody is told to set the key or the variables any more.
- **DB1** (`packages/service/client/`, `packages/service/guides/`, the passages on the page and on setups in the plugin's user guide, the README of `jeeves-skills` and `jeeves-cloud-setup`), after GD1: the Connect page as a dashboard, built from the controls the site already has.
- **MC1** (`packages/core/src/`, `packages/service/`, `packages/mcp/`, `packages/claude/`, and the texts that name a project's main chat), after DB1: the main chat of a claude.ai project, whose network can't reach an instance, is sent through the connector.
- **MC2** (the same places), after MC1: the environment decides. While a main chat's network refuses the instance, Claude sends it itself, with `server_transcript`, and the hooks don't try. Anywhere else, a main chat included, the hooks send, and Claude does only where they fail.

The owner then pre-releases every package, acceptance runs on the pre-release, and the release follows. jeeves-scripts-core takes the contracts in a PR of its own (row SC1), and is installed on a host before the service.

These hold in every one of them:

- **Nothing but the conversation leaves the machine.** Tool calls, results, reasoning and subagents are left out by `conversationOf` before a request is made, and before a long line is cut into parts. The drain applies it again.
- **No text goes to any instance before the person has chosen one,** and never to two.
- **A pass never appears in a log, in an error or in Claude's context.** Nothing changes anyone's `settings.json`.
- **The event endpoint stays compatible:** a plugin with a key works with a new server, and a new plugin with an old one.

Each PR is opened as a draft when its task starts. Its gates, the `jeeves-pull-requests` finishing passes and an independent review of its diff are completed in that PR before it is marked ready. A PR that outgrows one context window is split at a commit boundary. Branch names follow the commit hook (`feature/…`, `bugfix/…`, `chore/…`, `docs/…`) and carry no number the hook would take for an issue; a Claude cloud thread pushes its branch under that same name, not to the `claude/…` branch it is given. [CONTRIBUTING.md](CONTRIBUTING.md) covers setup and conventions; these rules sit on top of it.

## Source of truth

- The product spec on the Jeeves server is the source of truth: `jeeves-server-v3.23.0.md` and the two decision logs, `jeeves-server-decisions.md` and `jeeves-server-claude-decisions.md` (the Claude plugin's, closed: new decisions go in the server's). The Dev Plan of `jeeves-server-v3.23.0.md` is the plan of record for these PRs. Do only the task of your row, inside the footprint its Waves table gives; a change needed outside it is reported.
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
