# @karmaniverous/jeeves-server-mcp

What [jeeves-server](https://github.com/karmaniverous/jeeves-server)'s MCP endpoint gives MCP clients: the tool set and its settings, and the texts as content recipes.

| Export | What it is |
| --- | --- |
| `MCP_TOOL_ENTRIES` | The catalog entries (`SERVER_CATALOG` in `@karmaniverous/jeeves-server-core`) the endpoint offers as tools, in order. A tool's name is `server_` plus the entry name in snake case (`fileContent` is `server_file_content`). |
| `MCP_TOOL_PREFIX` | `server`: a tool's name is `server_` plus its entry name in snake case. |
| `MCP_SKILL` | The skill resource's identity, `{ uri: 'skill://jeeves-server/SKILL.md', name: 'jeeves-server' }`: the endpoint serves the guide under it, and a client plugin installs its skill under the same name. |
| `mcpToolSettings(limits)` | Each tool's settings, from the config limits (`{ maxTextBytes }`, the server's `mcp.maxTextBytes`), in the shape jeeves' `registerMcpEndpoint` takes as `tools`: every `*` path parameter named `path` (`MCP_PATH_PARAMETER`); `server_file_content` fixed to source text, refused binaries and listed links (`MCP_FILE_CONTENT_FIXED`) with `maxBytes` set to the limit; `server_browse` defaulting to `limit: 100` (`MCP_BROWSE_LIMIT`). A fixed value is left out of the tool's schema and can't be overridden; a default can. |
| `SERVER_RULES` | The recipe for the server `instructions` a client is given on connecting: short rules, always in the model's context. |
| `SERVER_GUIDE` | The recipe for the guide (Markdown): the tools, how to read, edit, create, organise and download files, jeeves' platform part on destructive calls, then paths, access and errors as an MCP key sees them. The server serves it as the `guide` entry (`GET /api/guide`, the `server_guide` tool); the MCP endpoint (`/mcp`) also serves it as its skill resource. |

A recipe is a `ContentRecipe` from `@karmaniverous/jeeves/content`: an ordered list of parts, defined once and evaluated where it is delivered (see jeeves' [Markdown Content](https://github.com/karmaniverous/jeeves/blob/main/guides/content.md) guide). The guide's own sections are `.md` files in this package's `content/`, bundled at build; its platform part is read from the installed `@karmaniverous/jeeves`, falling back to the text of the jeeves this package depends on.

- **The server** evaluates `SERVER_GUIDE` at runtime, on each call of the `guide` entry and each read of `/mcp`'s skill resource, and `SERVER_RULES` on each `/mcp` `initialize`, so an updated jeeves reaches the next call with no server release or restart.
- **A client plugin** that wants the guide installed as a skill (rather than fetched over MCP) evaluates `SERVER_GUIDE` at build, from its own pinned dependencies, and writes it with `renderSkill`, so its skill and the server's guide come from one definition:

```ts
import { composeContent } from '@karmaniverous/jeeves';
import { renderSkill } from '@karmaniverous/jeeves/content';
import { MCP_SKILL, SERVER_GUIDE } from '@karmaniverous/jeeves-server-mcp';

const body = await composeContent(SERVER_GUIDE, {
  context: 'build',
  from: import.meta.url,
});
const skill = renderSkill({
  name: MCP_SKILL.name,
  description: 'Find, read, edit and organise files on a Jeeves server.',
  body,
});
```

The package is browser-safe: it imports only `@karmaniverous/jeeves/content` and `@karmaniverous/jeeves-server-core/catalog` (for the tool types and each tool's path parameter), and a recipe is a description that does no I/O. It names no client: anything written for one client lives in that client's package.

```bash
npm install @karmaniverous/jeeves-server-mcp
```

Requires Node.js 24.22.2 or later.

## License

MIT
