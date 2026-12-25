import { describe, expect, it } from 'vitest';

import {
  type ConsentPageInput,
  defaultLevel,
  levelsUpTo,
  renderConsentPage,
} from './consentPage.js';

const input: ConsentPageInput = {
  requestId: 'req-1',
  clientName: 'Claude',
  redirectUri: 'https://claude.ai/api/mcp/auth_callback',
  resourceUrl: 'https://docs.example.com/mcp',
  insider: 'ann@example.com',
  unscoped: false,
  maxPermission: 'destructive',
};

describe('renderConsentPage', () => {
  it('names the client, the host its answer goes to, the resource and the insider', () => {
    const html = renderConsentPage(input);
    expect(html).toContain('Connect Claude?');
    expect(html).toContain('<code>claude.ai</code>');
    expect(html).toContain('https://docs.example.com/mcp');
    expect(html).toContain('ann@example.com');
    expect(html).toContain('action="/oauth2/authorize/continue"');
    expect(html).toContain('name="request" value="req-1"');
    expect(html).toContain('value="allow"');
    expect(html).toContain('value="deny"');
  });

  it('offers each level in plain words, write chosen by default', () => {
    const html = renderConsentPage(input);
    expect(html).toContain('<strong>read</strong>: see files');
    expect(html).toContain(
      '<strong>write</strong>: create and change files, including overwriting them',
    );
    expect(html).toContain(
      '<strong>destructive</strong>: delete and move files',
    );
    expect(html.match(/ checked/g)).toHaveLength(1);
    expect(html).toContain('value="write" checked');
  });

  it("warns an insider without scopes, and nobody else, that read reaches the server's secrets (Decision 222)", () => {
    const warning = "even a read-only app can read this server's secrets";
    const max = { ...input, unscoped: true };
    expect(renderConsentPage(max)).toContain(warning);
    expect(renderConsentPage({ ...max, maxPermission: 'read' })).toContain(
      warning,
    );
    expect(renderConsentPage(input)).not.toContain('secrets');
  });

  it('offers no level above the one asked for', () => {
    const html = renderConsentPage({ ...input, maxPermission: 'read' });
    expect(html).not.toContain('value="write"');
    expect(html).not.toContain('value="destructive"');
    expect(html).toContain('value="read" checked');
  });

  it('escapes what the client and the request supply', () => {
    const html = renderConsentPage({
      ...input,
      clientName: '<script>x</script>',
      requestId: '"><b>',
    });
    expect(html).not.toContain('<script>x');
    expect(html).not.toContain('"><b>');
    expect(html).toContain('&lt;script&gt;x&lt;/script&gt;');
  });

  it.each([
    'http://localhost:3118/callback',
    'http://127.0.0.1:9/cb',
    'http://[::1]:9/cb',
  ])('warns when the answer goes to this computer (%s)', (redirectUri) => {
    const html = renderConsentPage({ ...input, redirectUri });
    expect(html).toContain('Allow it only if you started it yourself');
  });

  it("names the host of a CIMD client's client_id beside its self-asserted name (Decision 163)", () => {
    const html = renderConsentPage({
      ...input,
      clientName: 'Claude',
      clientHost: 'evil.example',
    });
    expect(html).toContain(
      '<strong>Claude</strong> (from <code>evil.example</code>, answer sent to <code>claude.ai</code>)',
    );
  });

  it('says a static client is configured on this server, and escapes a host', () => {
    expect(renderConsentPage(input)).toContain(
      '<strong>Claude</strong> (configured on this server, answer sent to',
    );
    expect(renderConsentPage({ ...input, clientHost: '<b>x' })).toContain(
      'from <code>&lt;b&gt;x</code>',
    );
  });

  it('gives no warning for a web redirect', () => {
    expect(renderConsentPage(input)).not.toContain('started it yourself');
  });
});

describe('levelsUpTo and defaultLevel', () => {
  it.each([
    ['read', ['read'], 'read'],
    ['write', ['read', 'write'], 'write'],
    ['destructive', ['read', 'write', 'destructive'], 'write'],
  ] as const)('for %s', (max, levels, chosen) => {
    expect(levelsUpTo(max)).toEqual(levels);
    expect(defaultLevel(max)).toBe(chosen);
  });
});
