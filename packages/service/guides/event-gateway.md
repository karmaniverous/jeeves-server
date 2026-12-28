---
title: 'Event Gateway'
---

# Event Gateway

Jeeves Server includes a webhook gateway that receives HTTP POST requests, validates them against JSON Schema rules, and dispatches matched events to shell commands via a durable queue.

## Overview

![Event Gateway Flow](../../../diagrams/out/event-gateway-flow.png)

## Configuration

Events are defined in your config file:

```json
{
  "events": {
    "notion-page-update": {
      "schema": {
        "type": "object",
        "properties": {
          "type": { "const": "page.content_updated" }
        },
        "required": ["type"]
      },
      "cmd": "node /path/to/handler.js",
      "map": {
        "pageId": {
          "$": {
            "method": "$.lib._.get",
            "params": ["$.input", "data.page_id"]
          }
        },
        "type": {
          "$": { "method": "$.lib._.get", "params": ["$.input", "type"] }
        }
      },
      "timeoutMs": 60000
    }
  }
}
```

### Schema matching

Each event has a [JSON Schema](https://json-schema.org/) that's validated against the incoming request body using [ajv](https://ajv.js.org/). The **first matching** event wins — order matters if schemas could overlap.

Common patterns:

```json
// Match a specific event type
{ "type": "object", "properties": { "type": { "const": "page.content_updated" } }, "required": ["type"] }

// Match any object with an "action" field
{ "type": "object", "required": ["action"] }

// Match based on nested field
{ "type": "object", "properties": { "data": { "type": "object", "properties": { "status": { "const": "completed" } } } } }
```

### Body mapping with JsonMap

When an event config includes a `map` object, the incoming body is transformed via [@karmaniverous/jsonmap](https://github.com/karmaniverous/jsonmap) before being passed to the command. This extracts only the fields you need from potentially large webhook payloads.

The `lib` object available in mappings includes [`radash`](https://github.com/sodiray/radash) as `_`.

When `map` is omitted, the full webhook body is passed as-is.

**Example — Notion sends a large payload, we extract just two fields:**

```json
{
  "pageId": {
    "$": { "method": "$.lib._.get", "params": ["$.input", "data.page_id"] }
  },
  "type": {
    "$": { "method": "$.lib._.get", "params": ["$.input", "type"] }
  }
}
```

Input: `{ type: "page.content_updated", data: { page_id: "abc123", ... } }` Output to command: `{ pageId: "abc123", type: "page.content_updated" }`

## Authentication

Webhook callers must authenticate with a key that has scope access to `/event`:

```json
{
  "keys": {
    "webhook-notion": {
      "key": "random-seed-string",
      "scopes": ["/event"]
    }
  }
}
```

Your config contains a **seed** — a secret string that never leaves the server. The actual URL key is **derived** from the seed by the server. To get it:

```bash
curl -s "https://your-domain.com/insider-key" -H "X-API-Key: <your-seed>"
# Returns: { "key": "a1b2c3d4..." }
```

Use the returned key in webhook URLs:

```bash
curl -X POST "https://your-domain.com/event?k=<derived-key>" \
  -H "Content-Type: application/json" \
  -d '{"type": "page.content_updated", "data": {"page_id": "abc123"}}'
```

Admins (insiders with no scopes configured) can also copy an event URL from the **Share** menu: **Copy Event Link** signs `/event` with the admin's own key, and the menu's **Expires** setting applies (depth and directories never do). Rotating that admin's key invalidates every event URL it signed. Scripts get the same URL from `POST /api/event-link` (body `{ "expiry": "<Unix ms>" }`, optional) with an admin's credential. `/event` accepts event keys from machine keys and from insiders with no scopes, and refuses an expired one.

See the [Insiders, Outsiders & Sharing](sharing.md) guide for full details on the key model.

## Insider routes

An event route with `"insiders": true` takes events that insiders send as themselves, such as the Claude plugin's transcripts and records, and nothing else. Without the flag a route is a webhook route, as before.

- **Sending.** An insider sends to `/event` with their MCP key in the `X-Jeeves-Event-Key` header, never in the URL: any insider's MCP key counts, unless their own entry's `deny` covers `/event` (then `403 SERVER_OUT_OF_SCOPE`); a `deny` in a named scope or in their inline `scopes` doesn't stop them. With the header present, `k` is ignored. A header that is no insider's MCP key is refused with `401 SERVER_UNAUTHORIZED` and never falls back to `k`. The name is Jeeves's own: an `X-Event-Key` header, which other services send with their webhooks (Bitbucket does), is ignored. The [downloads](sharing.md#mcp-keys) read the header too; every other route ignores it.
- **Matching.** An event sent with `X-Jeeves-Event-Key` is matched only against insider routes, and an insider route only matches such an event (or a record from `server_record`). A webhook never reaches an insider route, even one signed with an insider's own event link. The answer is still `200 { "matched": "<route>" }`, or `{ "matched": null }`.
- **The stamp.** After the route's `map`, the server writes two top-level fields into the JSON the command reads on stdin, replacing any the body or the map produced, so a command can trust them:
  - `identity`: `{ insider, via, client?, participant? }`. `insider` is the sender's email, and `via` is `mcpKey` or `grant`: the kind of credential the event, the pass or `server_record` came through. `client` is the body's `client` when it is exactly `{ "name": <string>, "version": <string> }`: the client's own claim, copied as is. `participant` is the insider whose email the body's `participant` gives, compared without case.
  - `receivedAt`: when the server accepted the event (ISO 8601 UTC, with milliseconds), fixed in the queue entry.
- **Transcript passes.** Since 3.23 the Claude plugin's hooks need no key. Claude asks `POST /api/transcript-sharing` (the MCP tool `server_sharing`) on the person's own connector, a grant at any level or an MCP key, whether the session is kept. Once the person said yes, the answer holds a ticket, which the hooks trade once, within ten minutes, at `POST /api/transcript-pass` for a pass:
  - **What it does.** Sent in `X-Jeeves-Transcript-Pass`, it files the transcript of its one session, as the person whose connector it came from (the body's `participant` is ignored), and opens nothing else. It goes before `X-Jeeves-Event-Key` and `k`, and a bad one is `401 SERVER_UNAUTHORIZED` with no fallback to them.
  - **How long.** Seven days, renewed in the answer when it is more than a day old. It ends early with the grant or MCP key it came from.
  - **The answer** adds `sharing`: `on`, or `off`, `ask`, `wait` or `denied`, and then nothing was stored or logged.
- **Sent by Claude itself.** The main chat of a claude.ai project runs in an environment whose network nobody can open, and elsewhere the hooks can fail too. Claude then calls `POST /api/transcript` (the MCP tool `server_transcript`) with `session`, `project`, `cwd` and `messages`, each `{ id, at, from, text }`, where `from` is `user`, `claude` or `other`. Only `session` and each `text` are needed: Claude copies them by hand, so a missing or misspelt `id`, `at` or `from` is made up for. It takes only an `/mcp` bearer, at any level, and files the messages as that bearer's insider while sharing is on, each once by its `id`. The answer is `{ stored, sharing, message? }`, `message` saying why nothing was stored. A chunk that the `claude-transcript` route doesn't take is `501 SERVER_NOT_CONFIGURED`.
- **Sharing settings.** People turn sharing on or off for a session, a claude.ai project or all their sessions. The nearest setting counts: the session's, that of the session that started it, the project's, then the person's. A person's own setting is on, off or ask, and ask where they set nothing. They change it, and clear a project's or session's, on the **Connect** page (`PUT /api/transcript-setting`), or have Claude do it. All of it is kept in `<eventQueue>.sharing.json`, without any text. Off also drops what still waits in the queue.
  - **With an MCP key** a transcript is kept unless its nearest setting is off; `ask`, `wait` and no setting count as a yes. The settings are those of the `participant` the transcript names, else of the key's insider. It isn't kept either when that participant's own `deny` covers `/event`. In both cases the sender gets the usual answer. Such a transcript doesn't say which project it is from, so a project's setting doesn't stop it.
  - **If the file is damaged,** transcripts are refused (`500`) until you repair or delete it, and those already in the queue are given up after their retries. Prefer repairing: deleting it forgets every setting, and whoever had turned sharing off but still sends with a key is then kept again without being asked.
- **Retries.** A command on an insider route that fails (a non-zero exit or a timeout) is retried three times, after 30 seconds, 2 minutes and 10 minutes, then logged as `failed`. The failed entry waits in `<eventQueue>.retry.jsonl` (with its `attempt` and `notBefore`), so its batch settles at once and nothing else waits; each pass of the drain loop first runs the retries that are due. The file survives a restart and isn't rotated. A webhook route's command is never retried.
- **Logging.** An insider route's entry in the event log carries `insider`, never the body. A body whose `type` begins `jeeves.claude.` is never logged, matched or not.
- **Records.** `POST /api/record` (the MCP tool `server_record`) files a record of what a conversation settled. It takes only an `/mcp` bearer at the `write` level or above, a grant's access token or an insider's MCP key (any other credential is `403 SERVER_FORBIDDEN` naming `write`), is refused like an event when the insider's own `deny` covers `/event`, and posts `{ "type": "jeeves.claude.record", "v": 1, ...the input, receivedAt }` to the insider routes as that bearer's insider, `via` naming the bearer's kind (`grant` or `mcpKey`). `receivedAt` is when the server first saw the record's `recordId`: a retry with the same id within a day gets the same one, kept in memory and in `<eventQueue>.records.json` beside the queue, so a restart keeps it (ids older than a day are pruned). It answers `{ matched, recordId, receivedAt }`, `matched` being `null` when no insider route took it.

## Queue Processing

Events are processed through a **durable JSONL queue**:

1. **Append** — Matched events are appended to the queue file with metadata, one `\n`-terminated line each, under an in-process queue lock
2. **Drain** — A self-scheduling drain loop reads one batch at a time (no overlapping batches): at most 1 MiB from the cursor, complete lines only; the queue is never read whole
3. **Execute** — Each entry's `cmd` runs through the shell with the (optionally mapped) body piped as JSON to stdin, in a pool of `eventQueueConcurrency`: the next entry starts as soon as any running one finishes
4. **Timeout** — Commands are ended, with their process tree, after `timeoutMs` (per-event or the global `eventTimeoutMs` default; see [Timeouts](#timeouts))
5. **Errors logged** — The command is responsible for its own error handling; the queue processor logs and moves on
6. **Cursor** — Once every entry of the batch has finished, the cursor file (see [Cursor](#cursor)) moves past the batch, surviving restarts

The drain loop sleeps 5 seconds when there is nothing to do and continues at once after a batch.

### Queue configuration

| Key | Type | Default | Description |
| --- | --- | --- | --- |
| `eventQueue` | `string` | `{installDir}/logs/event-queue.jsonl` | Absolute path to the durable queue JSONL file. Cursor file is derived as `eventQueue + '.cursor'`. Set this to a stable location outside `node_modules`. |
| `eventQueueConcurrency` | `number` | `3` | Maximum number of queue entries processed concurrently within a single batch. |

### Queue entry format

```jsonl
{
  "ts": "2026-02-15T05:00:00Z",
  "event": "notion-page-update",
  "cmd": "node handler.js",
  "body": {
    "pageId": "abc123"
  },
  "timeoutMs": 60000
}
```

An insider route's entry also carries `"insiders": true` and `"insider": "<email>"`, and its `body` carries the server's `identity` and `receivedAt` ([Insider routes](#insider-routes)).

### Delivery: at least once

The queue survives server restarts. On startup, the processor reads the cursor file and resumes from where it left off. The cursor moves once per batch, after every entry in it has finished (success, failure or timeout), so a crash or restart mid-batch runs that batch again: an entry can run more than once. Make event commands idempotent.

### Cursor

The cursor file is the queue path plus `.cursor` (`logs/event-queue.cursor` when `eventQueue` isn't set). It is JSON, replaced atomically (temp file, then rename):

```json
{ "v": 1, "offset": 2048, "size": 4096, "head": "<sha256 hex>", "headLen": 64 }
```

| Field | Meaning |
| --- | --- |
| `offset` | Byte offset just past the last processed line |
| `size` | Queue size when the cursor was written |
| `head`, `headLen` | sha256 of the queue's first `headLen` bytes (`min(64, size)`); a queue that has only grown still matches |

A cursor from an earlier version (a plain byte offset) is still read. On each pass the processor checks the cursor against the queue:

| Cursor | Processing resumes at | Recorded |
| --- | --- | --- |
| Missing (new install) | the start of the queue | — |
| Unreadable, empty or not a cursor | the **end** of the queue: nothing already in it is replayed | error log; `queue_cursor_reset` in the event log; `health.eventQueue.lastCursorReset` |
| Past the end of the queue (truncated), or the queue's first bytes changed (replaced) | the start of the current queue: nothing in it is lost | warning; `queue_rewound`; `health.eventQueue.lastRewind` |

### Damaged lines

A write cut short (a full disk, a crash) leaves a line without its `\n`. Before the first append after start-up, each JSONL writer (the queue, the event log) checks the file's last byte and ends a torn line first, so the fragment stays on its own line. The processor leaves an unterminated last line for a later pass. A line that isn't a valid queue entry is skipped: a warning with its byte offset, a `queue_parse_error` entry (offset and a 200-character preview) in the event log, and a count in `health.eventQueue.parseErrors`. Later entries run as usual. Readers of the event log (`GET /api/events` and each event log write) skip malformed lines the same way.

### Rotation

When the processor has caught up and the queue is larger than 64 MiB, it renames the queue to `<queue>.1` (replacing any previous `.1`) under the queue lock and resets the cursor; the next append starts a fresh queue. If the rename fails (Windows may refuse while another process has the file open), rotation is tried again on a later idle pass. Only one `.1` generation is kept: processed entries aren't needed for delivery, and the event log keeps the history.

### Timeouts

When an entry's timeout fires:

- **Linux and macOS:** the command runs in its own process group. The group gets `SIGTERM`, then `SIGKILL` 5 seconds later.
- **Windows:** `taskkill /PID <pid> /T` ends the process tree, then `taskkill /PID <pid> /T /F` 5 seconds later.

The event log entry records `timedOut: true` and the exit code (`null` when the command was killed by a signal). The entry's pool slot frees when the command exits or, at the latest, 5 seconds after the forced kill.

### Status

`GET /status` reports the queue's progress in `health.eventQueue` (counts since the server started; timestamps ISO):

| Field | Meaning |
| --- | --- |
| `offset` | Byte offset the processor has reached |
| `size` | Queue size in bytes |
| `pendingBytes` | `size - offset` |
| `parseErrors` | Queue lines skipped as malformed |
| `lastCursorReset` | Last time an untrustworthy cursor was reset (optional) |
| `lastRewind` | Last time a truncated or replaced queue was processed from its start (optional) |

## Event Logging

All events — matched and unmatched — are logged to the event log file (co-located with the queue when `eventQueue` is configured, otherwise `{installDir}/logs/event-log.jsonl`):

```jsonl
{"ts":"2026-02-15T05:00:00Z","event":"notion-page-update","matched":true,"exitCode":0,"durationMs":1234}
{"ts":"2026-02-15T05:00:01Z","event":null,"matched":false,"bodyPreview":"..."}
{"ts":"2026-02-15T05:00:03Z","event":"claude-transcript","matched":true,"exitCode":0,"durationMs":210,"insider":"ann@example.com"}
{"ts":"2026-02-15T05:12:33Z","event":"claude-record","matched":true,"exitCode":1,"durationMs":95,"insider":"ann@example.com","attempt":3,"failed":true}
{"ts":"2026-02-15T05:00:02Z","kind":"insider_key_rotated","email":"ann@example.com","at":"2026-02-15T05:00:02Z"}
```

The server writes its own entries to the same log, each named by `kind`: queue incidents (`queue_parse_error`, `queue_cursor_reset`, `queue_rewound`), export errors (`pdf_export_error`, `docx_export_error`), key rotations (`insider_key_rotated`) and, from 3.17, the MCP-key, session-revocation (`insider_sessions_revoked`, `mcp_key_rotated`), download-link and file-operation events. Up to 3.16 these went to a separate `webhook-events.jsonl`, which nothing read or purged; that file is no longer written and can be deleted.

### Log purging

Log writes also purge entries older than `eventLogPurgeMs` (default: 30 days), at most once an hour, the server's own entries included. This keeps the log file from growing unbounded. The purged log replaces the file atomically (temp file, then rename), so a failed write leaves the previous log intact.

## Writing Event Handlers

Your command receives the (optionally mapped) body as JSON on **stdin**:

```javascript
// handler.js
const chunks = [];
process.stdin.on('data', (chunk) => chunks.push(chunk));
process.stdin.on('end', () => {
  const body = JSON.parse(Buffer.concat(chunks).toString());
  console.log('Received:', body.pageId);
  // Do your work here
});
```

**Key points:**

- The command runs in the server's working directory
- stdout/stderr are captured for logging
- Exit code 0 = success, anything else = failure (logged but not retried)
- The command must complete within `timeoutMs` or it's killed

## Global Settings

```json
{
  "eventTimeoutMs": 30000,
  "eventLogPurgeMs": 2592000000
}
```

## Monitoring

### Via API

```bash
# Get the 20 most recent event log entries (insiders with no scopes configured)
curl "http://localhost:1934/api/events?limit=20&k=<machine key>"
```

`GET /api/events?limit=N` (1–100, default 20) returns an array of entries, newest first. Webhook entries have `ts`, `event`, `matched`, `exitCode` and `durationMs` (and `timedOut: true` when the command timed out); unmatched ones also carry the stored body (`bodyPreview`, with `truncated` and `originalBytes` when it was cut at 256 KiB). The server's own entries have `ts`, `kind` and that kind's fields. It is only for insiders with no scopes configured: a machine key or insider session without `scopes`. Any configured scopes refuse access, even `allow: ['/**']`: such insider sessions get 403, and such machine keys are refused. `/status` does not return event log entries.

### Via log files

Check the event log for failures (adjust the path if `eventQueue` is configured):

```bash
# Recent failures
grep '"exitCode":' /path/to/event-log.jsonl | grep -v '"exitCode":0'

# Unmatched events (potential misconfiguration)
grep '"matched":false' /path/to/event-log.jsonl
```

## Example: Notion Webhook Integration

1. **Configure the event** in `your config file` (see Configuration above)
2. **Create a scoped key** for the webhook
3. **Register the webhook URL** in Notion:
   - Settings → Connections → Add a connection
   - Webhook URL: `https://your-domain.com/event?k=<webhook-derived-key>`
4. **Write your handler** to process the mapped body
5. **Verify** by triggering a page update and checking `logs/event-log.jsonl`

> **Note:** Notion signs webhooks with HMAC. For production use, add signature verification in your handler before processing.
