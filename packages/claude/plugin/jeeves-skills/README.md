# Jeeves skills

The skills for working with Jeeves, the same from every Jeeves instance. Install it once, beside one `jeeves-<instance>` plugin for each instance you use.

- **`jeeves-corpus-gateway`**: habits for reading and writing the corpus through an instance's MCP server.
- **`jeeves-status`**: whether each connected instance is reachable, who is signed in, and whether your plugins are up to date (`/jeeves-skills:jeeves-status`).
- **`jeeves-record`**: files a record of what a conversation settled.
- **`jeeves-cloud-setup`**: drafts the setup script of each cloud environment your sessions run on, the Default included.
- **Engineering and spec practice** from the host's `@karmaniverous/jeeves` (`jeeves-coding`, `jeeves-specs` and others).

## PR review hooks

`jeeves-skills` also runs hooks that hold pull requests to the PR review skill (`jeeves-pull-requests` by default):

- When Claude opens a pull request, it is told to run the skill on it before marking it ready. A pull request opened ready is first turned back into a draft.
- Claude can't mark a pull request ready until the skill has run in the session since the last push. You can always mark one ready yourself on GitHub.

The variable `JEEVES_PR_REVIEW_SKILL` names the skill to enforce; set it empty to turn the hooks off. They send nothing anywhere. They need Node 24.14.0 or later: in a cloud session whose `node` is older, they use the image's Node 24 or download one, from nodejs.org or npm's registry, and make it the session's `node` too.

## Install

In Claude Code, from any instance's marketplace (its dashboard gives the URL):

```text
/plugin install jeeves-skills@jeeves-<instance>
```

For claude.ai, upload the `jeeves-skills` zip from any instance's dashboard, once. The skills name MCP tools bare (`server_search`), so they work with every instance's plugin, and with a connector to an instance added by hand in place of its plugin, for someone who wants the tools and skills without transcripts.
