# @karmaniverous/jeeves-server-claude

The Claude plugin that a [jeeves-server](https://github.com/karmaniverous/jeeves-server) instance generates and serves. The instance writes in its own name, URL and description, then serves the result as `jeeves-<instance>` (its MCP entry, hooks and researcher). It also serves `jeeves-skills` (every skill), both as zips for claude.ai and as a hosted marketplace for Claude Code. Users never install this package directly: it is installed beside the server, which generates from it.

This release carries the **contracts**. The generator, skills, researcher and hooks follow in later releases of the same line.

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
