---
name: jeeves-record
description: Write a record of what a conversation settled (decided, rejected and checked) into a Jeeves corpus with server_record. Use when the user asks for a record, or when a conversation settles something worth keeping. Never on a timer.
---

# Writing a Jeeves record

A record is Claude's own summary of what a conversation settled, filed in the corpus under the signed-in insider and the conversation's thread. In chat it is the only way the conversation reaches the corpus.

## When

- The user asks for one, or the conversation settles something: a decision, a choice between options, a check that came out one way.
- Never periodically, and never for small talk.

## Which instance

With several Jeeves servers connected, file to the one the conversation is about. When that isn't clear, ask.

## The record

Call `server_record` with:

- `recordId`: a UUID you mint for this record. On a retry of the same record, reuse it, so the record files once.
- `thread`: in Claude Code, the session's id, which the session-start note gives. In chat, mint an id with the first record and reuse it for every later record in the conversation. If it was lost (after compaction, for example), a new one starts a new thread.
- `title`: one line, at most 200 characters.
- `decided`, `rejected`, `checked`: short statements, each a list (empty when there is nothing).
- `body` (optional): Markdown, at most 64 KiB, for what the lists can't hold.
- `project`, `cwd` (optional, Claude Code): the project and working directory.
- `client`: `{ "name": "jeeves-skills", "version": "<version>" }`, the installed `jeeves-skills` version when you know it (`claude plugin list` shows it), else `"unknown"`.

Write it as your summary, not as the user's words, and say so in the title or body. Keep anything confidential that doesn't belong in the corpus out of it.

## The answer

- `matched` names the route that filed it: tell the user the record was filed, with its `receivedAt`.
- `matched: null`: the instance has no route for records, so nothing was filed. Say so.
- A 403 naming `write`: the sign-in is read-only. Tell the user to reconnect at `write` or above; don't retry.
- Another failure: retry once with the same `recordId`, then report it.
