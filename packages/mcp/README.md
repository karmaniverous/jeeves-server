# @karmaniverous/jeeves-server-mcp

What [jeeves-server](https://github.com/karmaniverous/jeeves-server)'s MCP endpoint gives MCP clients, as data:

| Export | What it is |
| --- | --- |
| `MCP_TOOL_ENTRIES` | The catalog entries (`SERVER_CATALOG` in `@karmaniverous/jeeves-server-core`) the endpoint offers as tools, in order. A tool's name is `server_` plus the entry name in snake case (`fileContent` is `server_file_content`). |
| `SERVER_MCP_INSTRUCTIONS` | The server `instructions` a client is given on connecting: short rules, always in the model's context. |
| `SERVER_MCP_GUIDE` | The guide (Markdown): the tools, how to read, edit, create, organise and download files, then paths, access and errors as an MCP key sees them. The server serves it as the `guide` entry (`GET /api/guide`, the `server_guide` tool); the MCP endpoint (T17) also offers it as its skill resource. |

The server uses this package for its MCP endpoint. A client plugin that connects to that endpoint and wants the guide installed as a skill (rather than fetched over MCP) writes `SERVER_MCP_GUIDE` into its own skill file at build time, so the text it ships is the text the server serves.

The package is pure data and browser-safe: it imports only types from `@karmaniverous/jeeves-server-core/catalog`. It names no client: anything written for one client lives in that client's package.

```bash
npm install @karmaniverous/jeeves-server-mcp
```

```ts
import {
  MCP_TOOL_ENTRIES,
  SERVER_MCP_GUIDE,
  SERVER_MCP_INSTRUCTIONS,
} from '@karmaniverous/jeeves-server-mcp';
```

Requires Node.js 24.22.2 or later.

## License

MIT
