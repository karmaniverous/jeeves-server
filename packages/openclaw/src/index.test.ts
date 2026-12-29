import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  getConfigRoot,
  type PluginApi,
  resetInit,
  type ToolDescriptor,
} from '@karmaniverous/jeeves';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { CONFIG_ROOT_UNSET_WARNING } from './configRoot.js';
import register from './index.js';

const BASE_URL = 'http://127.0.0.1:1934';
const PUBLIC_URL = 'https://jeeves.example.com';

/** A reply `server_drives` accepts, carrying a server URL to rewrite. */
const DRIVES = [{ letter: 'j', label: `${BASE_URL}/browse/j/a.md` }];

function createApi(overrides: Partial<PluginApi> = {}) {
  const tools = new Map<string, ToolDescriptor>();
  const warn = vi.fn();
  const api: PluginApi = {
    registerTool: (tool: ToolDescriptor) => {
      tools.set(tool.name, tool);
    },
    logger: { warn },
    ...overrides,
  };
  return { api, tools, warn };
}

/** Config root holding a server config with a publicUrl. */
function makeConfigRoot(): string {
  const root = mkdtempSync(join(tmpdir(), 'jeeves-server-openclaw-'));
  mkdirSync(join(root, 'jeeves-server'), { recursive: true });
  writeFileSync(
    join(root, 'jeeves-server', 'config.json'),
    JSON.stringify({ publicUrl: PUBLIC_URL }),
  );
  return root;
}

const manifest = JSON.parse(
  readFileSync(new URL('../openclaw.plugin.json', import.meta.url), 'utf-8'),
) as { contracts: { tools: string[] } };

describe('register', () => {
  let root: string;

  beforeEach(() => {
    root = makeConfigRoot();
    vi.stubEnv('JEEVES_CONFIG_ROOT', '');
    vi.stubEnv('JEEVES_SERVER_PUBLIC_URL', '');
    vi.stubGlobal(
      'fetch',
      vi.fn(() =>
        Promise.resolve(
          new Response(JSON.stringify(DRIVES), {
            status: 200,
            headers: { 'Content-Type': 'application/json' },
          }),
        ),
      ),
    );
  });

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
    resetInit();
    rmSync(root, { recursive: true, force: true });
  });

  it(
    'succeeds with no config, warns once, and registers every manifest tool',
    {
      meta: {
        harm: 'outage',
        catches:
          'The plugin throws while it registers on a host that has not been set up yet.',
      },
    },
    () => {
      const { api, tools, warn } = createApi();

      expect(() => {
        register(api);
      }).not.toThrow();

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0]?.[0]).toBe(CONFIG_ROOT_UNSET_WARNING);
      expect([...tools.keys()].sort()).toEqual(
        [...manifest.contracts.tools].sort(),
      );
      expect(() => getConfigRoot()).toThrow(/init\(\) must be called first/);
    },
  );
});
