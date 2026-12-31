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
 * runner proxy and OAuth, Decisions 28 and 29). `resource: 'mcp'` puts
 * the entry in the `mcp` resource (Decision 127): it admits an insider's
 * bearer MCP key (the MCP tools, `raw`, the exports and `fileUpload`,
 * Decisions 48 and 231; every other entry refuses it) and a grant's access token for `/mcp`, each held
 * by the access hook to the level the entry's catalog `kind` needs
 * (Decisions 128, 141; the MCP key holds all three, Decision 134); `sessionOnly` admits only a session
 * cookie (the MCP-key, revocation and grant routes); `bearerOnly` admits
 * only an `mcp` bearer, a grant or an MCP key (`record`, Decision 179, `sharing` and `transcript`);
 * `tools` admits a caller whose scopes allow `/jeeves-tools`, and also takes
 * a machine key as a bearer token and a tools link (`toolsDownload`, spec
 * 3.22 Design 4); `eventKeyHeader` takes an MCP key in `X-Jeeves-Event-Key`
 * when the request has no other credential (the downloads, Decision 231);
 * `runner` admits a caller whose access to `/runner` includes the entry's
 * level (server spec 3.24, Design 1); `pathLevel` is the level that the path
 * in the address needs, where it isn't the entry's (`pathCopy`'s source).
 *
 * @packageDocumentation
 */

import type {
  ResourceId,
  ServerEntryName,
} from '@karmaniverous/jeeves-server-core';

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
      resource?: ResourceId;
      sessionOnly?: true;
      bearerOnly?: true;
      tools?: true;
      runner?: true;
      eventKeyHeader?: true;
      pathLevel?: 'read';
    };

/** An entry's access with every option resolved. */
export interface RouteAccess {
  /** The access class. */
  class: AccessClass;
  /** True when the insider-seed insider key authenticates the entry. */
  loginSeedKey: boolean;
  /** True when machine keys with scopes are refused (`SERVER_FORBIDDEN`). */
  noScopedMachineKey: boolean;
  /**
   * The resource the entry belongs to (Decision 127): a bearer credential
   * for it (an MCP key, or a grant's access token) is admitted; elsewhere
   * an MCP key is `SERVER_FORBIDDEN` and an access token isn't one.
   */
  resource?: ResourceId;
  /** True when only a session cookie is admitted (`SERVER_FORBIDDEN`). */
  sessionOnly: boolean;
  /**
   * True when only a bearer of the entry's resource is admitted (a grant
   * or an MCP key; anything else is `SERVER_FORBIDDEN` naming the level).
   */
  bearerOnly: boolean;
  /** The fixed content path, for an entry without a `*` segment. */
  contentPath?: '/';
  /** True when access to `/jeeves-tools` decides (`auth/accessLevel.ts`). */
  tools?: true;
  /** True when access to `/runner` decides, at the entry's level. */
  runner?: true;
  /**
   * True when an MCP key in `X-Jeeves-Event-Key` counts, on a request with no
   * other credential.
   */
  eventKeyHeader?: true;
  /** The level the path in the address needs, where it isn't the entry's. */
  pathLevel?: 'read';
}

/** An insider entry that scopes can't limit: no scoped machine keys. */
const UNSCOPED_KEYS_ONLY = {
  class: 'insider',
  noScopedMachineKey: true,
} as const satisfies RouteAccessValue;

/** An entry of the runner proxy: the caller's level on `/runner` decides. */
const RUNNER = {
  ...UNSCOPED_KEYS_ONLY,
  runner: true,
} as const satisfies RouteAccessValue;

/**
 * An entry of the `mcp` resource: an MCP tool, `raw` or an export. It also admits an
 * insider's MCP key (Decision 48) and an access token for `/mcp`
 * (Decision 127).
 *
 * @param accessClass - The class.
 * @returns The entry's access.
 */
const withMcpKey = (accessClass: AccessClass) =>
  ({ class: accessClass, resource: 'mcp' }) as const satisfies RouteAccessValue;

/**
 * A download of what the insider may read: raw files and exports. It also
 * takes the MCP key a cloud environment adds as `X-Jeeves-Event-Key`
 * (Decision 231).
 */
const DOWNLOAD = {
  class: 'content',
  resource: 'mcp',
  eventKeyHeader: true,
} as const satisfies RouteAccessValue;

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
    drives: { class: 'navigation', contentPath: '/', resource: 'mcp' },
    browse: withMcpKey('navigation'),
    fileContent: withMcpKey('content'),
    fileWrite: withMcpKey('content+insider'),
    fileEdit: withMcpKey('content+insider'),
    fileMutate: 'content+insider',
    raw: DOWNLOAD,
    export: DOWNLOAD,
    exportCacheClear: 'content+insider',
    exportMermaid: DOWNLOAD,
    exportPlantUml: DOWNLOAD,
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
    // Its address names the source, which is only read.
    pathCopy: { ...withMcpKey('content+insider'), pathLevel: 'read' },
    pathMove: withMcpKey('content+insider'),
    pathRename: withMcpKey('content+insider'),
    diagram: 'public',
    // The handler checks a `path` against the caller's scopes.
    renderDiagram: withMcpKey('insider'),
    publicContent: 'public',
    claudeMarketplace: 'public',
    claudeArchive: 'public',
    claudeDashboard: { class: 'insider', sessionOnly: true },
    toolsDownload: { class: 'insider', resource: 'mcp', tools: true },
    share: 'insider',
    shareFor: { class: 'insider', loginSeedKey: true },
    contentLink: 'public',
    readmeLink: 'public',
    resolvePath: withMcpKey('insider'),
    rotateKey: { class: 'insider', loginSeedKey: true },
    receiveEvent: 'eventKey',
    listEvents: 'admin',
    eventLink: 'admin',
    // Filed as the bearer's insider: a grant or an MCP key (Decision 179).
    record: { class: 'insider', resource: 'mcp', bearerOnly: true },
    // The connector's own settings; its answer's ticket is what `transcriptPass`
    // takes, and nothing else (server spec 3.23, Design 16).
    sharing: { class: 'insider', resource: 'mcp', bearerOnly: true },
    // The same connector's transcript, where no pass can (Design 19).
    transcript: { class: 'insider', resource: 'mcp', bearerOnly: true },
    transcriptSetting: { class: 'insider', sessionOnly: true },
    transcriptPass: 'public',
    systemStatus: 'admin',
    // `target: 'all'` is also the admin rule, checked by the handler.
    revokeSessions: { class: 'insider', sessionOnly: true },
    mcpKey: { class: 'insider', sessionOnly: true },
    mcpKeyCreate: { class: 'insider', sessionOnly: true },
    mcpKeyRotate: { class: 'insider', sessionOnly: true },
    grants: { class: 'insider', sessionOnly: true },
    grantRevoke: { class: 'insider', sessionOnly: true },
    oauthStart: UNSCOPED_KEYS_ONLY,
    oauthStatus: UNSCOPED_KEYS_ONLY,
    oauthToken: UNSCOPED_KEYS_ONLY,
    runnerListJobs: RUNNER,
    runnerGetJob: RUNNER,
    runnerListRuns: RUNNER,
    runnerRunJob: RUNNER,
    runnerEnableJob: RUNNER,
    runnerDisableJob: RUNNER,
    runnerStatus: RUNNER,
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
    ...(options.resource ? { resource: options.resource } : {}),
    sessionOnly: options.sessionOnly ?? false,
    bearerOnly: options.bearerOnly ?? false,
    ...(options.contentPath ? { contentPath: options.contentPath } : {}),
    ...(options.tools ? { tools: options.tools } : {}),
    ...(options.runner ? { runner: options.runner } : {}),
    ...(options.pathLevel ? { pathLevel: options.pathLevel } : {}),
    ...(options.eventKeyHeader ? { eventKeyHeader: true as const } : {}),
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
