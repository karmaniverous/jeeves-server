/**
 * The access class of every server catalog entry (`ROUTE_ACCESS`, Decision 8): who may call it and which scope rule applies. Exhaustive over `SERVER_CATALOG`, so an unclassified entry is a compile error. Pure.
 *
 * @remarks
 * Classes: `public` (anyone; a credential is resolved but never fails the
 * request), `navigation` and `content` (an identity or a share credential,
 * checked against the content path), `content+insider` (an identity only,
 * on a content path), `insider` (an identity; handlers check the paths they
 * address), `admin` (an identity with no scopes, Decision 12),
 * `machineSeed` (raw machine seed in `X-API-Key`) and `eventKey` (a machine
 * key valid for `/event`). `loginSeedKey` admits the insider-seed insider
 * key (only `shareFor` and `rotateKey`); `contentPath` fixes the content
 * path of an entry without a `*` segment (`drives`); `noScopedMachineKey`
 * refuses machine keys with scopes on entries scopes can't limit (the
 * runner proxy and OAuth, Decisions 28 and 29). `mcpKey` admits an
 * insider's bearer MCP key (the MCP tools, `raw` and `fileUpload`, Decision 48; every
 * other entry refuses it); `sessionOnly` admits only a session cookie
 * (the MCP-key and revocation routes).
 *
 * @packageDocumentation
 */

import type { ServerEntryName } from '@karmaniverous/jeeves-server-core';

/** An access class. */
export type AccessClass =
  | 'public'
  | 'navigation'
  | 'content'
  | 'content+insider'
  | 'insider'
  | 'admin'
  | 'machineSeed'
  | 'eventKey';

/** An entry's access: its class plus the class's options. */
export type RouteAccessValue =
  | AccessClass
  | {
      class: AccessClass;
      loginSeedKey?: true;
      contentPath?: '/';
      noScopedMachineKey?: true;
      mcpKey?: true;
      sessionOnly?: true;
    };

/** An entry's access with every option resolved. */
export interface RouteAccess {
  /** The access class. */
  class: AccessClass;
  /** True when the insider-seed insider key authenticates the entry. */
  loginSeedKey: boolean;
  /** True when machine keys with scopes are refused (`SERVER_FORBIDDEN`). */
  noScopedMachineKey: boolean;
  /** True when an MCP key is admitted; elsewhere it is `SERVER_FORBIDDEN`. */
  mcpKey: boolean;
  /** True when only a session cookie is admitted (`SERVER_FORBIDDEN`). */
  sessionOnly: boolean;
  /** The fixed content path, for an entry without a `*` segment. */
  contentPath?: '/';
}

/** An insider entry that scopes can't limit: no scoped machine keys. */
const UNSCOPED_KEYS_ONLY = {
  class: 'insider',
  noScopedMachineKey: true,
} as const satisfies RouteAccessValue;

/**
 * A content or navigation entry that is an MCP tool (or `raw`): it also
 * admits an insider's MCP key (Decision 48).
 *
 * @param accessClass - The class.
 * @returns The entry's access.
 */
const withMcpKey = (accessClass: AccessClass) =>
  ({ class: accessClass, mcpKey: true }) as const satisfies RouteAccessValue;

/** The access class of every catalog entry. */
export const ROUTE_ACCESS: Readonly<Record<ServerEntryName, RouteAccessValue>> =
  {
    status: 'public',
    config: 'admin',
    configApply: 'admin',
    health: 'public',
    authStatus: 'public',
    sendMagicLink: 'public',
    pathKey: 'machineSeed',
    insiderKey: 'machineSeed',
    search: withMcpKey('insider'),
    searchFacets: withMcpKey('insider'),
    drives: { class: 'navigation', contentPath: '/', mcpKey: true },
    browse: withMcpKey('navigation'),
    fileContent: withMcpKey('content'),
    fileWrite: withMcpKey('content+insider'),
    fileEdit: withMcpKey('content+insider'),
    fileMutate: 'content+insider',
    raw: withMcpKey('content'),
    export: 'content',
    exportCacheClear: 'content+insider',
    exportMermaid: 'content',
    exportPlantUml: 'content',
    linkInfo: withMcpKey('navigation'),
    fileImage: withMcpKey('content'),
    // Identity only: no share credential mints a share link (Decision 50).
    downloadLink: withMcpKey('content+insider'),
    guide: withMcpKey('insider'),
    fileCreate: withMcpKey('content+insider'),
    fileUpload: withMcpKey('content+insider'),
    // Identity only, as downloadLink (Decisions 97, 113).
    uploadLink: withMcpKey('content+insider'),
    directoryCreate: withMcpKey('content+insider'),
    pathDelete: withMcpKey('content+insider'),
    pathCopy: withMcpKey('content+insider'),
    pathMove: withMcpKey('content+insider'),
    pathRename: withMcpKey('content+insider'),
    diagram: 'public',
    // The handler checks a `path` against the caller's scopes.
    renderDiagram: withMcpKey('insider'),
    publicContent: 'public',
    share: 'insider',
    shareFor: { class: 'insider', loginSeedKey: true },
    contentLink: 'public',
    readmeLink: 'public',
    resolvePath: withMcpKey('insider'),
    rotateKey: { class: 'insider', loginSeedKey: true },
    receiveEvent: 'eventKey',
    listEvents: 'admin',
    eventLink: 'admin',
    systemStatus: 'admin',
    // `target: 'all'` is also the admin rule, checked by the handler.
    revokeSessions: { class: 'insider', sessionOnly: true },
    mcpKey: { class: 'insider', sessionOnly: true },
    mcpKeyCreate: { class: 'insider', sessionOnly: true },
    mcpKeyRotate: { class: 'insider', sessionOnly: true },
    oauthStart: UNSCOPED_KEYS_ONLY,
    oauthStatus: UNSCOPED_KEYS_ONLY,
    oauthToken: UNSCOPED_KEYS_ONLY,
    runnerListJobs: UNSCOPED_KEYS_ONLY,
    runnerGetJob: UNSCOPED_KEYS_ONLY,
    runnerListRuns: UNSCOPED_KEYS_ONLY,
    runnerRunJob: UNSCOPED_KEYS_ONLY,
    runnerEnableJob: UNSCOPED_KEYS_ONLY,
    runnerDisableJob: UNSCOPED_KEYS_ONLY,
    runnerStatus: UNSCOPED_KEYS_ONLY,
  };

/**
 * An entry's access, options resolved.
 *
 * @param name - Entry name.
 * @returns Its access.
 */
export function routeAccess(name: ServerEntryName): RouteAccess {
  const value = ROUTE_ACCESS[name];
  const options: Exclude<RouteAccessValue, AccessClass> =
    typeof value === 'string' ? { class: value } : value;
  return {
    class: options.class,
    loginSeedKey: options.loginSeedKey ?? false,
    noScopedMachineKey: options.noScopedMachineKey ?? false,
    mcpKey: options.mcpKey ?? false,
    sessionOnly: options.sessionOnly ?? false,
    ...(options.contentPath ? { contentPath: options.contentPath } : {}),
  };
}

/** True when the class addresses a content path (share credentials apply). */
export function hasContentPath(access: RouteAccess): boolean {
  return (
    access.class === 'navigation' ||
    access.class === 'content' ||
    access.class === 'content+insider'
  );
}
