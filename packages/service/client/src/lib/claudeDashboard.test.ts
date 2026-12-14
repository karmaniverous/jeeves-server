/**
 * The MCP page's Claude helpers: Claude Code's commands for the instance's marketplace, browse links with encoded segments, and the headline for each generation error.
 */
import { describe, expect, it } from 'vitest';

import {
  browseLink,
  claudeCodeInstallCommands,
  errorHeadline,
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
        '/plugin marketplace add https://x.test/claude/marketplace.json',
        '/plugin install jeeves-x-test@jeeves-x-test',
        '/plugin install jeeves-skills@jeeves-x-test',
      ].join('\n'),
    );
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
