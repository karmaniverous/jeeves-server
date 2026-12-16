/**
 * The MCP page's Claude helpers: Claude Code's commands for the instance's marketplace (in a session and from the shell), the instance's MCP address, a download's file name, browse links with encoded segments, and the headline for each generation error.
 */
import { describe, expect, it } from 'vitest';

import {
  browseLink,
  claudeCodeInstallCommands,
  downloadName,
  errorHeadline,
  instanceMcpUrl,
} from './claudeDashboard';

describe('claudeCodeInstallCommands', () => {
  it('adds the marketplace and installs both plugins from it', () => {
    expect(
      claudeCodeInstallCommands(
        'https://x.test/claude/marketplace.json',
        'jeeves-x-test',
        'jeeves-skills',
      ),
    ).toBe(
      [
        '# In a Claude Code session in your terminal:',
        '/plugin marketplace add https://x.test/claude/marketplace.json',
        '/plugin install jeeves-x-test@jeeves-x-test',
        '/plugin install jeeves-skills@jeeves-x-test',
        '',
        '# Or from your shell, without a session:',
        'claude plugin marketplace add https://x.test/claude/marketplace.json',
        'claude plugin install jeeves-x-test@jeeves-x-test',
        'claude plugin install jeeves-skills@jeeves-x-test',
      ].join('\n'),
    );
  });
});

describe('instanceMcpUrl', () => {
  it.each([
    ['https://x.test/claude/marketplace.json', 'https://x.test/mcp'],
    ['https://x.test/j/claude/marketplace.json', 'https://x.test/j/mcp'],
    ['https://x.test/other/market.json', 'https://x.test/mcp'],
  ])('%s gives %s', (marketplaceUrl, mcpUrl) => {
    expect(instanceMcpUrl(marketplaceUrl)).toBe(mcpUrl);
  });
});

describe('downloadName', () => {
  it('is the last segment, decoded', () => {
    expect(
      downloadName('https://x.test/claude/jeeves-skills-0.3.0%2Bb01aadea.zip'),
    ).toBe('jeeves-skills-0.3.0+b01aadea.zip');
  });
});

describe('browseLink', () => {
  it.each([
    [
      'j/domains/claude/ann@example.com/',
      '/browse/j/domains/claude/ann%40example.com/',
    ],
    ['//j/a b', '/browse/j/a%20b'],
  ])('links %s', (browsePath, link) => {
    expect(browseLink(browsePath)).toBe(link);
  });
});

describe('errorHeadline', () => {
  it.each([
    ['missing', false, 'not installed'],
    ['outOfRange', false, "outside this server's range"],
    ['serverOutOfRange', false, "doesn't support this server's version"],
    ['NO_INPUTS', true, 'the previous build'],
    ['NO_INPUTS', false, 'could not be generated'],
  ])('%s (served %s)', (code, served, text) => {
    expect(errorHeadline(code, served)).toContain(text);
  });
});
