---
title: User Guide
---

# Jeeves for Claude: user guide

Each Jeeves instance serves two Claude plugins: its own, `jeeves-<instance>` (the instance's MCP server, its hooks and the read-only `researcher`), and `jeeves-skills` (every Jeeves skill, the same from every instance). Install one `jeeves-<instance>` for each instance you use, and one `jeeves-skills` for all of them.

<!-- The sections below are filled in as the plugin's work lands; the numbers follow the plugin spec's list (§4.15). -->

## Settings

The instance's plugin has three settings. Claude Code asks for them when you enable the plugin, and `/plugin` changes them. A setting you leave unset takes its default.

| Setting | Default | Cloud variable | What it does |
| --- | --- | --- | --- |
| `mcp_key` | none | none: a network secret | Your MCP key from the instance's dashboard. It signs the transcripts you share, and is needed only with `share_transcripts`. Claude Code keeps it in its credential store. |
| `share_transcripts` | off | `JEEVES_SHARE_TRANSCRIPTS` | Send your session logs to the instance. |
| `transcript_projects` | none | `JEEVES_TRANSCRIPT_PROJECTS` | The project folders (absolute paths, or globs with `*` and `**`) whose sessions may be sent. With none listed, nothing is sent. |

- **Locally,** the hooks read each setting, and where a setting is unset, its cloud variable (the table's third column) from your environment. The key comes from the setting alone. A `transcript_projects` value that isn't a JSON list reads as a comma-separated list.
- **In a cloud session,** the hooks read only the cloud environment's variables, set in the environment's settings: a claude.ai upload carries no plugin settings. `JEEVES_SHARE_TRANSCRIPTS` is on when it is `true` (or `1`, `yes`, `on`), and `JEEVES_TRANSCRIPT_PROJECTS` is a comma-separated list, so a folder whose path holds a comma can't be listed. The key is never a variable there: add it as a network secret for the instance's host, sent in the header `X-Jeeves-Event-Key`, so that the environment's proxy adds it and it never enters the container.
- **A shared cloud environment's** variables and network secret apply to every member's sessions. With sharing on there, each member's sessions in the listed folders are sent, each filed under its own member.

## Updates

An installed plugin is a copy. Its version is the package's version with a hash of what the instance serves, so any change on the instance (a new plugin release, a new description, new skills) is a new version. At the start of a session, the instance's plugin compares its version with the one the instance serves and says how to update. `jeeves-status` does the same for `jeeves-skills`.

- **Claude Code:** turn on auto-update for the instance's marketplace (`/plugin`, then **Marketplaces**). For an organisation, set `autoUpdate: true` for the marketplace in managed settings. Auto-update runs after a random delay of up to ten minutes. `DISABLE_UPDATES`, `DISABLE_AUTOUPDATER` and `CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC` each stop it, silently.
- **claude.ai:** download the new zip from the instance's dashboard and upload it as an update to the existing plugin, not as a new one. The plugin keeps its connector, the connector's name and its sign-in.
- **A cloud environment's setup script:** update the claude.ai upload and the setup script together, so the two copies stay at one version.
- **Mid-session:** after an update installed during a session, the hooks run the old copy until you run `/reload-plugins` or start a new session.

Renaming the instance (`branding.name`) changes only what people read. The plugin's name, its tool names and any permission rules written for them come from the instance's host, so they stay. A new domain is a new plugin: uninstall the old one and install the new.

## Removing

- **Uninstalling** the instance's plugin leaves its state folder, `~/.claude/jeeves/<plugin name>/`, so a reinstall still sends what earlier sessions left unsent. Delete the folder to drop it.
- **Removing a claude.ai upload** leaves the connector it brought. Remove the connector separately, in claude.ai's connectors.
- **A cloud environment** keeps its variables (`JEEVES_SHARE_TRANSCRIPTS`, `JEEVES_TRANSCRIPT_PROJECTS`) and its network secret after the plugin is gone. Remove them in the environment's settings. When the owner of a shared environment leaves, the operator replaces its network secret, which is that owner's key.

## Surfaces

|  | Claude Code (terminal, IDE, desktop) | Claude Code cloud sessions | Cowork | Chat |
| --- | --- | --- | --- | --- |
| The instance's MCP | The plugin's own server, signed in with `/mcp` | The connector the claude.ai upload brings | The connector | The connector |
| `jeeves-skills` | Yes | Yes | Yes | Yes |
| The `researcher` | Yes | Yes | Yes | No: chat runs no agents |
| Hooks | Yes | Yes | Not verified | No: chat runs no hooks |
| Transcripts | When you turn sharing on | When the environment turns sharing on | Not verified | No |

- **Chat** gets the skills and the instance's MCP, as a connector. It runs no hooks and no agents, so nothing of a chat reaches the corpus except a record you ask for (`jeeves-record`).
- **Cowork** loads the plugin from the claude.ai upload, hooks included, but nothing there has been verified.
