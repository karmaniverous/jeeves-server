# Jeeves for Claude

This plugin connects Claude to one Jeeves instance: the organisation's shared corpus of documents, specs, notes and records, served by jeeves-server. Its name and connection are this instance's own, written in by the instance that served it.

It brings:

- **The instance's MCP server**, which signs in by OAuth (`/mcp` in Claude Code, or the claude.ai connector). Every file tool works within the scopes of the insider who signs in.
- **Hooks**, which need Node 24.14.0 or later (in a cloud session they see to that themselves) and keep each session's state under `~/.claude/jeeves/<plugin name>/`. They tell Claude about the instance at each session's start, remind it to search the corpus first, ask you before a delete, move or rename, and keep the instance's pages read through its tools. They have Claude ask whether to save a conversation to the instance, and send what you and Claude said once you agree.
- **The `researcher` subagent**, which answers a question from the corpus with page links and keeps long searches out of the conversation. It is read-only.

Install `jeeves-skills` beside it, once for all your instances: it holds the skills (`jeeves-corpus-gateway`, `jeeves-status`, `jeeves-record`, `jeeves-cloud-setup` and the engineering skills).

## Install

In Claude Code, add the instance's marketplace (its dashboard gives the URL), then install this plugin and `jeeves-skills` from it:

```text
/plugin marketplace add https://<instance>/claude/marketplace.json
/plugin install jeeves-<instance>@jeeves-<instance>
/plugin install jeeves-skills@jeeves-<instance>
```

For claude.ai (chat, Cowork and cloud sessions), upload both zips from the instance's dashboard. For cloud sessions, also ask Claude to run `jeeves-cloud-setup` for your Default environment (sessions started without choosing an environment run there) and for each project's environment, so that every session gets the plugins and reaches the instance.

## Updates and removal

Turn on auto-update for the instance's marketplace. Uninstalling leaves `~/.claude/jeeves/<plugin name>/`; delete it to drop anything left unsent.
