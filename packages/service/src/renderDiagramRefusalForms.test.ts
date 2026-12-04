// @vitest-environment node
/**
 * `renderDiagram` through the real app, over REST and `/mcp`, with a stand-in
 * jar that writes PlantUML's refusal to stderr in both forms PlantUML uses
 * (T30b, #351 finding 33): 1.2026.10 closes the report with
 * `Error line N in standard input`, 1.2026.1 (an older configured
 * `plantuml.jarPath`) doesn't. Both are 400 `SERVER_INVALID_REQUEST` with
 * PlantUML's message, the line number only when the jar names it; a run
 * with no `ERROR` report (a crash, a killed JVM) stays a failed render, 502
 * (Decision 90 (1)).
 */

import fs from 'node:fs';
import path from 'node:path';

import { toToolName } from '@karmaniverous/jeeves/catalog';
import { MCP_TOOL_PREFIX } from '@karmaniverous/jeeves-server-mcp';
import {
  afterAll,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from 'vitest';

/** The stand-in jar (`testing/fakeJar.ts`): what the next run writes. */
const run = vi.hoisted(() => ({ stderr: '' }));
vi.mock('node:child_process', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ...(await import('./testing/fakeJar.js')).fakeChildProcess(() => {
    throw Object.assign(new Error('exit 200'), {
      stdout: Buffer.from('<svg>PlantUML error image</svg>'),
      stderr: Buffer.from(run.stderr),
    });
  }),
}));

const { getConfig, initConfig } = await import('./config/index.js');
const { connectMcp, routeErrorOf } = await import('./testing/mcpClient.js');
const { MCP_KEYS, startMcpWire } = await import('./testing/mcpWire.js');

/** What both jar versions write before the message. */
const HEAD = [
  'Picked up JAVA_TOOL_OPTIONS: -Dx=1',
  'ERROR',
  '1',
  'cannot include /etc/hosts',
];

/** The two forms of one refusal, and the message each gives. */
const FORMS = [
  [
    '1.2026.10 (closing line)',
    [...HEAD, 'Error line 2 in standard input', ''].join('\r\n'),
    'PlantUML refused the diagram: cannot include /etc/hosts (line 2)',
  ],
  [
    '1.2026.1 (no closing line)',
    [...HEAD, ''].join('\n'),
    'PlantUML refused the diagram: cannot include /etc/hosts',
  ],
] as const;

/** A run that wrote output and failed without PlantUML's report. */
const CRASH =
  'Picked up JAVA_TOOL_OPTIONS: -Dx=1\nException in thread "main"\n';

let mcp: Awaited<ReturnType<typeof startMcpWire>>;
let client: Awaited<ReturnType<typeof connectMcp>>;
const SOURCE = {
  type: 'plantuml',
  source: '@startuml\n!include /etc/hosts\n@enduml',
};

beforeAll(async () => {
  mcp = await startMcpWire();
  client = await connectMcp(mcp.wire.app, MCP_KEYS.admin);
});

beforeEach(() => {
  // Any existing file passes the route's jar check; the stand-in runs.
  const { configPath } = getConfig();
  const config = JSON.parse(fs.readFileSync(configPath, 'utf8')) as object;
  fs.writeFileSync(
    configPath,
    JSON.stringify({
      ...config,
      plantuml: { jarPath: path.resolve(configPath), servers: [] },
    }),
  );
  initConfig(configPath);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  return () => {
    vi.restoreAllMocks();
    mcp.apply();
  };
});

afterAll(async () => {
  await client.close();
  await mcp.wire.close();
});

/** POST the source to renderDiagram with the admin's MCP key. */
async function overRest() {
  const res = await mcp.wire.app.inject({
    method: 'POST',
    url: '/api/render-diagram',
    headers: {
      authorization: `Bearer ${MCP_KEYS.admin}`,
      'content-type': 'application/json',
    },
    payload: JSON.stringify(SOURCE),
  });
  return { statusCode: res.statusCode, ...res.json<object>() };
}

/** Call `server_render_diagram` with the source. */
const overMcp = async () =>
  routeErrorOf(
    await client.callTool({
      name: toToolName(MCP_TOOL_PREFIX, 'renderDiagram'),
      arguments: SOURCE,
    }),
  );

describe("renderDiagram: PlantUML's refusal in either stderr form", () => {
  it.each(FORMS)(
    '%s is 400 with its message, over REST and /mcp',
    async (_form, stderr, message) => {
      run.stderr = stderr;
      const expected = {
        statusCode: 400,
        code: 'SERVER_INVALID_REQUEST',
        message,
      };
      expect(await overRest()).toMatchObject(expected);
      expect(await overMcp()).toMatchObject(expected);
    },
  );

  it('keeps a run with no ERROR report a failed render (502)', async () => {
    run.stderr = CRASH;
    const expected = { statusCode: 502, code: 'SERVER_EXPORT_FAILED' };
    expect(await overRest()).toMatchObject(expected);
    expect(await overMcp()).toMatchObject(expected);
  });
});
