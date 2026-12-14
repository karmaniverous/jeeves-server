# @karmaniverous/jeeves-server-claude

The Claude plugin that a [jeeves-server](https://github.com/karmaniverous/jeeves-server) instance generates and serves. The instance writes in its own name, URL and description, then serves the result as `jeeves-<instance>` (its MCP entry, hooks and researcher). It also serves `jeeves-skills` (every skill), both as zips for claude.ai and as a hosted marketplace for Claude Code. Users never install this package directly: it is installed beside the server, which generates from it.

This release carries the **contracts**, the **generator**, the skills and the researcher. The hooks follow in later releases of the same line.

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
  packageFiles: await readPackageFiles(), // package.json, assets/, plugin/, skills/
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
| The instance's | `jeeves-` and the public host without a leading `jeeves` (`jeeves.example.com` gives `jeeves-example-com`) | `plugin.json` (display name, author, `network.hosts`, `userConfig`, privacy policy), `.mcp.json` (one HTTP server at `<publicUrl>/mcp`), `hooks/instance.json`, `agents/researcher.md`, README and icon. No skills |
| `jeeves-skills` | `jeeves-skills` | This package's skills (`jeeves-corpus-gateway`, `jeeves-status`, `jeeves-record`, `jeeves-cloud-setup`) and every skill folder of the host's `skills/general/`, one grouping folder down written in at `skills/<skill>/`. Nothing that differs by instance |

Each version is `<package version>+<first 8 hex of the sha256 of the plugin's files>` (the manifest's `version` left out), so any change in what an instance serves is a new version. `generate()` throws a `GenerateError` whose `code` says why it refused: `NO_PUBLIC_URL`, `DUPLICATE_SKILL`, `OVER_LIMITS` (claude.ai's 5,000 files or 200 MB), `MISSING_PACKAGE_FILE` or `INVALID_INPUTS`.

`npm run validate:plugin` generates a sample of both plugins and runs `claude plugin validate --strict --profile directory` on each; CI runs it with the latest Claude Code.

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
