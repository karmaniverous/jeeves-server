/**
 * One working request for each entry of the catalog, for the tests that go through all of it: the entries with a path name a Markdown file, or a new neighbour of it, in a folder the caller gives. Typed over the catalog, so a new entry doesn't compile until it has a request here. Pure. Test support.
 *
 * @packageDocumentation
 */

import type { ServerEntryName } from '@karmaniverous/jeeves-server-core';

/** What a request sends, without its credential. */
export interface CatalogRequest {
  url: string;
  payload?: object;
}

/** The file the requests are about. */
export interface RequestTarget {
  /** Its folder's browse path, without a leading slash. */
  folder: string;
  /** Its name, a Markdown file's. */
  file: string;
  /** Its text, one line. */
  text: string;
  /** Its sha256, which an MCP key must send to write over it. */
  sha256: string;
  /** Where it is on disk. */
  fsPath: string;
}

/**
 * The requests.
 *
 * @param target - The file they are about.
 * @returns One for each entry.
 */
export function catalogRequests(
  target: RequestTarget,
): Record<ServerEntryName, CatalogRequest> {
  const { folder, file, sha256: expectedSha256 } = target;
  const at = `${folder}/${file}`;
  const line = target.text.trim();
  const session = '0b7f6a5e-4c3d-4b2a-9f1e-1234567890ab';
  const userConfirmed = true;
  return {
    status: { url: '/status' },
    config: { url: '/config' },
    configApply: { url: '/config/apply', payload: { patch: {} } },
    health: { url: '/health' },
    authStatus: { url: '/api/auth/status' },
    sendMagicLink: {
      url: '/api/auth/magic',
      payload: { email: 'nobody@wire.test' },
    },
    pathKey: { url: `/key?path=/${at}` },
    insiderKey: { url: '/insider-key' },
    search: { url: '/api/search', payload: { query: 'x' } },
    searchFacets: { url: '/api/search/facets' },
    drives: { url: '/api/drives' },
    browse: { url: `/api/path/${folder}` },
    fileContent: { url: `/api/file/${at}` },
    fileWrite: {
      url: `/api/file/${at}`,
      payload: { content: 'changed\n', expectedSha256 },
    },
    fileEdit: {
      url: `/api/edit-file/${at}`,
      payload: {
        edits: [{ oldText: line, newText: 'changed' }],
        expectedSha256,
      },
    },
    fileMutate: {
      url: `/api/file/${at}`,
      payload: {
        action: 'edit-block',
        startLine: 1,
        endLine: 1,
        content: 'changed',
      },
    },
    raw: { url: `/api/raw/${at}` },
    export: { url: `/api/export/${folder}?format=tar` },
    exportCacheClear: { url: `/api/export-cache/${at}` },
    exportMermaid: { url: `/api/mermaid-export/${at}` },
    exportPlantUml: { url: `/api/plantuml-export/${at}` },
    linkInfo: { url: `/api/link-info/${at}` },
    diagram: { url: '/api/diagram/mermaid/none' },
    renderDiagram: {
      url: '/api/render-diagram',
      payload: { type: 'mermaid', path: at },
    },
    publicContent: { url: '/api/public-content/none' },
    fileImage: { url: `/api/image/${at}` },
    downloadLink: { url: `/api/download-link/${at}` },
    guide: { url: '/api/guide' },
    fileCreate: {
      url: `/api/create-file/${folder}/created.md`,
      payload: { content: 'new\n' },
    },
    fileUpload: {
      url: `/api/upload/${folder}/uploaded.bin`,
      payload: Buffer.from([0, 1, 2]),
    },
    uploadLink: {
      url: `/api/upload-link/${folder}/linked.bin`,
      payload: { mode: 'create' },
    },
    directoryCreate: {
      url: `/api/create-directory/${folder}/new-folder`,
      payload: {},
    },
    pathDelete: { url: `/api/delete/${at}`, payload: { userConfirmed } },
    pathCopy: {
      url: `/api/copy/${at}`,
      payload: { destination: folder, name: 'copied.md' },
    },
    pathMove: {
      url: `/api/move/${at}`,
      payload: { destination: folder, name: 'moved.md', userConfirmed },
    },
    pathRename: {
      url: `/api/rename/${at}`,
      payload: { name: 'renamed.md', userConfirmed },
    },
    share: { url: '/api/share', payload: { path: `/${at}` } },
    shareFor: {
      url: '/api/util/share-for',
      payload: { path: `/${at}`, insiders: ['someone@outside.test'] },
    },
    contentLink: { url: '/api/content-link/none' },
    readmeLink: { url: '/api/readme-link' },
    resolvePath: {
      url: `/api/resolve-path?fsPath=${encodeURIComponent(target.fsPath)}`,
    },
    rotateKey: { url: '/api/rotate-key', payload: {} },
    receiveEvent: { url: '/event', payload: { kind: 'ping' } },
    listEvents: { url: '/api/events' },
    eventLink: { url: '/api/event-link', payload: {} },
    record: {
      url: '/api/record',
      payload: {
        recordId: session,
        thread: session,
        title: 'A record',
        decided: [],
        rejected: [],
        checked: [],
        client: { name: 'jeeves-skills', version: '1.0.0' },
      },
    },
    sharing: { url: '/api/transcript-sharing', payload: { session } },
    transcript: {
      url: '/api/transcript',
      payload: { session, messages: [{ role: 'user', text: 'hello' }] },
    },
    transcriptSetting: {
      url: '/api/transcript-setting',
      payload: { set: { level: 'person', sharing: 'off' } },
    },
    transcriptPass: {
      url: '/api/transcript-pass',
      payload: { ticket: 'none' },
    },
    oauthStart: {
      url: '/api/oauth/start',
      payload: {
        provider: 'wire',
        account: 'new',
        clientId: 'c',
        clientSecret: 's',
      },
    },
    oauthStatus: { url: '/api/oauth/status?provider=wire&account=me' },
    oauthToken: { url: '/api/oauth/token?provider=wire&account=me' },
    runnerListJobs: { url: '/api/runner/jobs' },
    runnerGetJob: { url: '/api/runner/jobs/alpha' },
    runnerListRuns: { url: '/api/runner/jobs/alpha/runs' },
    runnerRunJob: { url: '/api/runner/jobs/alpha/run', payload: {} },
    runnerEnableJob: { url: '/api/runner/jobs/alpha/enable', payload: {} },
    runnerDisableJob: { url: '/api/runner/jobs/alpha/disable', payload: {} },
    runnerStatus: { url: '/api/runner/status' },
    systemStatus: { url: '/api/system-status' },
    revokeSessions: {
      url: '/api/revoke-sessions',
      payload: { target: 'self' },
    },
    mcpKey: { url: '/api/mcp-key' },
    mcpKeyCreate: { url: '/api/mcp-key', payload: {} },
    mcpKeyRotate: { url: '/api/mcp-key/rotate', payload: {} },
    grants: { url: '/api/grants' },
    grantRevoke: { url: '/api/grants/none' },
    claudeMarketplace: { url: '/claude/marketplace.json' },
    claudeArchive: { url: '/claude/none.zip' },
    claudeDashboard: { url: '/api/claude' },
    toolsDownload: { url: '/jeeves-tools/jeeves-tools.tgz' },
  };
}
