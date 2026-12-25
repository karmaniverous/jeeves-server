/**
 * Tests for the access class table: its owner-fixed limits (Decision 8, 12).
 *
 * @packageDocumentation
 */

import {
  SERVER_CATALOG,
  type ServerEntryName,
} from '@karmaniverous/jeeves-server-core';
import { describe, expect, it } from 'vitest';

import { ROUTE_ACCESS, routeAccess } from './routeAccess.js';

const NAMES = SERVER_CATALOG.entries.map((e) => e.name);
const where = (test: (name: ServerEntryName) => boolean) =>
  NAMES.filter(test).sort();

describe('ROUTE_ACCESS', () => {
  it('classifies every catalog entry and nothing else', () => {
    expect(Object.keys(ROUTE_ACCESS).sort()).toEqual([...NAMES].sort());
  });

  it('admits the insider-seed key only on shareFor and rotateKey', () => {
    expect(where((n) => routeAccess(n).loginSeedKey)).toEqual([
      'rotateKey',
      'shareFor',
    ]);
  });

  it('fixes a content path only on drives', () => {
    expect(where((n) => routeAccess(n).contentPath !== undefined)).toEqual([
      'drives',
    ]);
    expect(routeAccess('drives')).toEqual({
      class: 'navigation',
      loginSeedKey: false,
      noScopedMachineKey: false,
      resource: 'mcp',
      sessionOnly: false,
      bearerOnly: false,
      contentPath: '/',
    });
  });

  it('refuses scoped machine keys only on the runner proxy and OAuth', () => {
    expect(where((n) => routeAccess(n).noScopedMachineKey)).toEqual([
      'oauthStart',
      'oauthStatus',
      'oauthToken',
      'runnerDisableJob',
      'runnerEnableJob',
      'runnerGetJob',
      'runnerListJobs',
      'runnerListRuns',
      'runnerRunJob',
      'runnerStatus',
    ]);
    expect(routeAccess('runnerStatus')).toEqual({
      class: 'insider',
      loginSeedKey: false,
      noScopedMachineKey: true,
      sessionOnly: false,
      bearerOnly: false,
    });
  });

  it('admits only a browser session on revokeSessions, the MCP-key routes, the grant routes and the Claude dashboard (next-api.md; Decision 144)', () => {
    const sessionOnly = [
      'claudeDashboard',
      'grantRevoke',
      'grants',
      'mcpKey',
      'mcpKeyCreate',
      'mcpKeyRotate',
      'revokeSessions',
    ] as const;
    expect(where((n) => routeAccess(n).sessionOnly)).toEqual(sessionOnly);
    for (const name of sessionOnly)
      expect(routeAccess(name)).toEqual({
        class: 'insider',
        loginSeedKey: false,
        noScopedMachineKey: false,
        sessionOnly: true,
        bearerOnly: false,
      });
  });

  it('admits only an mcp bearer on record (Decision 179)', () => {
    expect(where((n) => routeAccess(n).bearerOnly)).toEqual(['record']);
    expect(routeAccess('record')).toEqual({
      class: 'insider',
      loginSeedKey: false,
      noScopedMachineKey: false,
      resource: 'mcp',
      sessionOnly: false,
      bearerOnly: true,
    });
  });

  it('gives fileEdit the access fileWrite has: identities only, MCP keys included', () => {
    expect(routeAccess('fileEdit')).toEqual(routeAccess('fileWrite'));
    expect(routeAccess('fileEdit')).toMatchObject({
      class: 'content+insider',
      resource: 'mcp',
    });
  });

  it('admits MCP keys only on the MCP tool entries, raw, fileUpload (Decision 48) and toolsDownload', () => {
    expect(where((n) => routeAccess(n).resource === 'mcp')).toEqual([
      'browse',
      'directoryCreate',
      'downloadLink',
      'drives',
      'fileContent',
      'fileCreate',
      'fileEdit',
      'fileImage',
      'fileUpload',
      'fileWrite',
      'guide',
      'linkInfo',
      'pathCopy',
      'pathDelete',
      'pathMove',
      'pathRename',
      'raw',
      'record',
      'renderDiagram',
      'resolvePath',
      'search',
      'searchFacets',
      'toolsDownload',
      'uploadLink',
    ]);
  });

  it('gives uploadLink the access downloadLink has: identities only, MCP keys included', () => {
    expect(routeAccess('uploadLink')).toEqual(routeAccess('downloadLink'));
  });

  it('declares the bearer scheme exactly on the entries that admit MCP keys', () => {
    const bearer = SERVER_CATALOG.entries
      .filter(
        (e) =>
          e.auth !== 'none' && e.auth.schemes.some((s) => s.in === 'bearer'),
      )
      .map((e) => e.name)
      .sort();
    expect(bearer).toEqual(where((n) => routeAccess(n).resource === 'mcp'));
  });

  it('makes config, configApply, eventLink, listEvents and systemStatus the admin entries', () => {
    expect(where((n) => routeAccess(n).class === 'admin')).toEqual([
      'config',
      'configApply',
      'eventLink',
      'listEvents',
      'systemStatus',
    ]);
  });

  it('gives every wildcard content entry a content class', () => {
    const content = SERVER_CATALOG.entries.filter(
      (e) =>
        e.path.endsWith('/*') &&
        ['navigation', 'content', 'content+insider'].includes(
          routeAccess(e.name).class,
        ),
    );
    expect(content.map((e) => e.name).sort()).toEqual([
      'browse',
      'directoryCreate',
      'downloadLink',
      'export',
      'exportCacheClear',
      'exportMermaid',
      'exportPlantUml',
      'fileContent',
      'fileCreate',
      'fileEdit',
      'fileImage',
      'fileMutate',
      'fileUpload',
      'fileWrite',
      'linkInfo',
      'pathCopy',
      'pathDelete',
      'pathMove',
      'pathRename',
      'raw',
      'uploadLink',
    ]);
  });
});
