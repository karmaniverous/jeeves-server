# Jeeves skills

The skills for working with Jeeves, the same from every Jeeves instance. Install it once, beside one `jeeves-<instance>` plugin for each instance you use.

- **`jeeves-corpus-gateway`**: habits for reading and writing the corpus through an instance's MCP server.
- **`jeeves-status`**: whether each connected instance is reachable, who is signed in, and whether your plugins are up to date (`/jeeves-skills:jeeves-status`).
- **`jeeves-record`**: files a record of what a conversation settled.
- **`jeeves-cloud-setup`**: drafts a cloud environment's setup script.
- **Engineering and spec practice** from the host's `@karmaniverous/jeeves` (`jeeves-coding`, `jeeves-specs` and others).

## Install

In Claude Code, from any instance's marketplace (its dashboard gives the URL):

```text
/plugin install jeeves-skills@jeeves-<instance>
```

For claude.ai, upload the `jeeves-skills` zip from any instance's dashboard, once. The skills name MCP tools bare (`server_search`), so they work with every instance's plugin.
