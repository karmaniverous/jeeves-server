/**
 * The Claude plugin's researcher allow-list (`READ_TOOLS` in `@karmaniverous/jeeves-server-claude/contracts`) against this server: it is exactly the MCP tools whose catalog entry is a read, so a new read tool, or a tool that starts to write, can't drift past the researcher's guard (Claude plugin spec §4.6, Decision 42).
 */

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { READ_TOOLS } from '@karmaniverous/jeeves-server-claude/contracts';
import { SERVER_CATALOG } from '@karmaniverous/jeeves-server-core';
import {
  MCP_TOOL_ENTRIES,
  MCP_TOOL_PREFIX,
} from '@karmaniverous/jeeves-server-mcp';
import { expect, it } from 'vitest';

it(
  'lists exactly the MCP tools whose catalog kind is read',
  {
    meta: {
      harm: 'access',
      catches:
        'The researcher, which may only read, is let use a tool that writes.',
    },
  },
  () => {
    const reads = MCP_TOOL_ENTRIES.filter(
      (name) => SERVER_CATALOG.byName(name).kind === 'read',
    ).map((name) => toToolName(MCP_TOOL_PREFIX, name));
    expect([...READ_TOOLS].sort()).toEqual(reads.sort());
  },
);
