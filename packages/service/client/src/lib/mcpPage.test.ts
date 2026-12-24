/**
 * The Connect page's pure helpers (next-mcp.md, MCP page): the key is masked to its first characters; the guide's placeholders are filled, escaped, on the guide page with the masked key or left as placeholders; the tool list is the code's selection, by MCP tool name; an auth status is a session only for an insider named by email.
 */
import { MCP_TOOL_ENTRIES } from '@karmaniverous/jeeves-server-mcp';
import { describe, expect, it } from 'vitest';

import { isInsiderSession } from './AuthStatusContext';
import {
  fillGuide,
  guidePageValues,
  maskKey,
  mcpToolRows,
  mcpUrlOrPlaceholder,
} from './mcpPage';

describe('maskKey', () => {
  it('keeps the first four characters and masks the rest', () => {
    expect(maskKey('abcdef0123')).toBe('abcd••••••');
  });

  it('masks nothing of a key no longer than four', () => {
    expect(maskKey('abc')).toBe('abc');
  });
});

describe('guidePageValues', () => {
  it('gives the server URL and the masked key of a key reply', () => {
    expect(
      guidePageValues({ url: 'https://j.test/mcp', key: 'abcdef0123' }),
    ).toEqual({ mcpUrl: 'https://j.test/mcp', key: 'abcd••••••' });
  });

  it.each([
    ['no reply (the key could not be read)', null],
    ['no key yet and no public origin', { url: null, key: null }],
  ])('keeps the placeholders with %s', (_name, reply) => {
    expect(guidePageValues(reply)).toEqual({
      mcpUrl: 'https://<this server>/mcp',
      key: 'YOUR_MCP_KEY',
    });
  });
});

describe('fillGuide', () => {
  const html =
    '<p>Endpoint <code>YOUR_MCP_URL</code></p><pre>curl -H "Bearer YOUR_MCP_KEY" YOUR_SERVER_URL/api/upload/x</pre>';

  it('fills the URL, the server URL and the key', () => {
    expect(fillGuide(html, { mcpUrl: 'https://j.test/mcp', key: 'k1' })).toBe(
      '<p>Endpoint <code>https://j.test/mcp</code></p><pre>curl -H "Bearer k1" https://j.test/api/upload/x</pre>',
    );
  });

  it('escapes what it inserts', () => {
    const filled = fillGuide('<p>YOUR_MCP_URL YOUR_MCP_KEY</p>', {
      mcpUrl: 'https://<this server>/mcp',
      key: `"'&<b>`,
    });
    expect(filled).toBe(
      '<p>https://&lt;this server&gt;/mcp &quot;&#39;&amp;&lt;b&gt;</p>',
    );
  });
});

describe('mcpUrlOrPlaceholder', () => {
  it('keeps a known URL and names the placeholder otherwise', () => {
    expect(mcpUrlOrPlaceholder('https://j.test/mcp')).toBe(
      'https://j.test/mcp',
    );
    expect(mcpUrlOrPlaceholder(null)).toBe('https://<this server>/mcp');
  });
});

describe('mcpToolRows', () => {
  it('lists every selected entry as its MCP tool, with its description', () => {
    const rows = mcpToolRows();
    expect(rows).toHaveLength(MCP_TOOL_ENTRIES.length);
    expect(rows.map((r) => r.name)).toContain('server_file_content');
    expect(rows.map((r) => r.name)).toContain('server_auth_status');
    for (const row of rows) expect(row.description).not.toBe('');
  });
});

describe('isInsiderSession', () => {
  it.each([
    [{ isInsider: true, email: 'a@x.test' }, true],
    [{ isInsider: true, email: 'key:primary' }, false],
    [{ isInsider: true }, false],
    [{ isInsider: false, email: 'a@x.test' }, false],
  ])('%j → %s', (status, expected) => {
    expect(isInsiderSession(status)).toBe(expected);
  });
});
