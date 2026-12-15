# @karmaniverous/jeeves-server-claude

The Claude plugin that a [jeeves-server](https://github.com/karmaniverous/jeeves-server) instance generates and serves. The instance writes in its own name, URL and description, then serves the result as `jeeves-<instance>` (its MCP entry, hooks and researcher). It also serves `jeeves-skills` (every skill), both as zips for claude.ai and as a hosted marketplace for Claude Code. Users never install this package directly: it is installed beside the server, which generates from it.

This release carries the **contracts**, the **generator**, the skills, the researcher and the **hook foundation**. The hooks' grounding, guards and transcripts follow in later releases of the same line.

## Generator

`generate(inputs)` (the package's main export) builds both plugins as byte-reproducible zips, with no I/O of its own (Claude plugin spec §4.2, §4.13):

```ts
import {
  generate,
  readPackageFiles,
  readTree,
} from '@karmaniverous/jeeves-server-claude';

const { plugin, skills, instance } = generate({
  packageVersion, // this package's version
  packageFiles: await readPackageFiles(), // package.json, assets/, plugin/, skills/, built hooks
  generalSkills: await readTree(`${jeevesRoot}/skills/general`), // the host's @karmaniverous/jeeves
  publicUrl: 'https://jeeves.example.com',
  brandingName: 'Jeeves',
  description, // claude.description, or the server's generic line
  privacyPolicyUrl, // optional
});
// plugin, skills: { name, version, zip, sha256 }; instance: the hooks' instance file
```

| Plugin | Name | Holds |
| --- | --- | --- |
| The instance's | `jeeves-` and the public host without a leading `jeeves` (`jeeves.example.com` gives `jeeves-example-com`) | `plugin.json` (display name, author, `network.hosts`, `userConfig`, privacy policy), `.mcp.json` (one HTTP server at `<publicUrl>/mcp`), the hooks (`hooks/hooks.json`, the bundled scripts and `hooks/instance.json`), `agents/researcher.md`, README and icon. No skills |
| `jeeves-skills` | `jeeves-skills` | This package's skills (`jeeves-corpus-gateway`, `jeeves-status`, `jeeves-record`, `jeeves-cloud-setup`) and every skill folder of the host's `skills/general/`, one grouping folder down written in at `skills/<skill>/`. Nothing that differs by instance |

Each version is `<package version>+<first 8 hex of the sha256 of the plugin's files>` (the manifest's `version` left out), so any change in what an instance serves is a new version. `generate()` throws a `GenerateError` whose `code` says why it refused: `NO_PUBLIC_URL`, `DUPLICATE_SKILL`, `OVER_LIMITS` (claude.ai's 5,000 files or 200 MB), `MISSING_PACKAGE_FILE` or `INVALID_INPUTS`.

`readPackageFiles()` reads the hook scripts from the package's build (`dist/plugin-hooks/`), so a checkout must be built first (`npm run build`); it throws otherwise.

`npm run validate:plugin` builds the package, generates a sample of both plugins and runs `claude plugin validate --strict --profile directory` on each; CI runs it with the latest Claude Code.

## Hooks

The instance's plugin runs two bundled scripts from `hooks/hooks.json` (Claude plugin spec §4.6), each self-contained (Zod bundled in), since a plugin's hooks run without `node_modules`:

- `node-check.mjs`, run first at `SessionStart`: on a Node older than the hooks need (24.14.0, the first Node 24 with `http.setGlobalProxyFromEnv()`), it tells the user and Claude once, at the session's start, that the hooks are off.
- `jeeves.mjs <event>`, for `session-start`, `subagent-start`, `user-prompt-submit`, `pre-tool-use` and `post-tool-use`. It calls `http.setGlobalProxyFromEnv()`, so that every request goes through `HTTPS_PROXY` when it is set, then reads the hook input, its settings by surface (in a cloud session, `CLAUDE_CODE_REMOTE` set, only the `JEEVES_*` variables; elsewhere the plugin option, else the variable), and the instance file beside it, and runs the event's hook. A hook fails open: with a Node too old, input or an instance file it can't read, a state file it doesn't know, or any error, it writes nothing.

What each event does (§4.6):

- `SessionStart`: the grounding (the instance's name, its corpus description and the thread id for `jeeves-record`), redone on `compact` and `resume`; at the session's start only, a `GET /status` (2 seconds at most) that adds a line when the server is outside the supported range and an update notice when the instance serves a different version of the plugin.
- `SubagentStart`: the corpus note, so a subagent knows the corpus too.
- `UserPromptSubmit`: each link to the instance in the prompt becomes its browse path and the tool that reads it.
- `PreToolUse`: the researcher may use only the instance's read tools; a fetch of the instance's pages (WebFetch, or curl, wget or their PowerShell forms) is denied in favour of its tools, except a signed download or upload link; a delete, move or rename asks the user (a dry run goes through); and a filesystem or web search gets a search-first reminder, at most three times for each kind, until a search of the corpus follows a reminder of that kind.
- `PostToolUse`: notes that the corpus was searched, and in a cloud session learns its own tool names.

Each session's state is one file, `~/.claude/jeeves/<plugin>/<session_id>.json` (under `CLAUDE_CONFIG_DIR` when that is set), checked against `stateFileSchema` and changed only under `<session_id>.lock`: created exclusively, waited for up to a second, removed as stale after 30 seconds, and written by renaming a temporary file over the old one. The first hook of a session creates the file, recording the working directory and the transcript gate; at `SessionStart`, the first copy of the plugin claims the session, and on `compact` or `resume` only the grounding is redone. No session shares transcripts until the transcript hooks decide the gate.

MCP tools are matched by the end of their name (`__server_search$`), whatever the prefix, and a hook acts only on its own instance's tools (`mcp__plugin_<plugin>_<plugin>__` locally, `mcp__<plugin>__` from the connector); in a cloud session that hasn't yet seen its own name, on any Jeeves tool.

The [user guide](guides/user-guide.md) covers installing, updating and removing the plugins.

## Contracts

`@karmaniverous/jeeves-server-claude/contracts` holds the Zod schemas (imported from `zod` alone) for every shape that two components must agree on (Claude plugin spec §4.13). A reader refuses a `v` it doesn't know.

| Schema | Shape | Written by | Read by |
| --- | --- | --- | --- |
| `instanceFileSchema` | `hooks/instance.json`: the plugin's name, URL, host, display name, server range and corpus description | the generator | the hooks |
| `claudeStatusSchema` | the `claude` object of `/status` and `server_status` | jeeves-server | the hooks, `jeeves-status` |
| `marketplaceSchema` | the instance's `marketplace.json`: two `archive` entries, no `version` | jeeves-server | Claude Code |
| `stateFileSchema` | the per-session state file | the hooks | the hooks |
| `transcriptChunkSchema` | a `jeeves.claude.transcript` chunk posted to `/event` (under 900 KiB) | the transcript hooks | jeeves-server |
| `eventAnswerSchema`, `isTranscriptAck` | `/event`'s `{ matched }`: only `claude-transcript` acknowledges a chunk | jeeves-server | the transcript hooks |
| `recordInputSchema`, `recordEventSchema`, `recordAnswerSchema` | `server_record`'s input, the `jeeves.claude.record` event, its answer | `jeeves-record`, jeeves-server | jeeves-server, the drain |
| `identitySchema` | the server's `identity`: `{ insider, via, client?, participant? }`, where `client` is any `{ name, version }` the body sent (`copiedClientSchema`) | jeeves-server | the drain |
| `stdinEventSchema` | an insider-route event as a drain command reads it on stdin: the chunk or record, with the server's `identity` and `receivedAt` | jeeves-server | the drain |
| `filedEnvelopeSchema` | a filed file, `{ v, metadata, message }` | the drain | jeeves-watcher's rule, readers |
| `READ_TOOLS` | the server's read tools by bare name (`server_search`, …), the only MCP tools the `researcher` may call | jeeves-server's catalog (its tests check the list) | the hooks |

Each schema's type is exported beside it (`InstanceFile`, `TranscriptChunk`, …). The building blocks are exported too: `pluginNameSchema` (`jeeves-<name>`), `instancePluginNameSchema` (any of those but `SKILLS_PLUGIN`, `jeeves-skills`), `clientSchema` (what a sender claims) and `isoMillisSchema`.

## Fixtures

`@karmaniverous/jeeves-server-claude/contracts/fixtures` exports, for each shape, `valid` examples its schema accepts and `invalid` ones it refuses: `instanceFile`, `claudeStatus`, `marketplace`, `stateFile`, `transcriptChunk`, `eventAnswer`, `recordInput`, `recordEvent`, `recordAnswer`, `stdinEvent` and `filedEnvelope`. It also exports the shared `values` (one instance, insider, session and record). The plugin, jeeves-server and jeeves-scripts-core test their sides against the same fixtures:

```ts
import { stdinEvent } from '@karmaniverous/jeeves-server-claude/contracts/fixtures';

for (const event of Object.values(stdinEvent.valid)) {
  // the drain files it
}
for (const event of Object.values(stdinEvent.invalid)) {
  // the drain refuses it (and exits 0)
}
```

## License

BSD-3-Clause
