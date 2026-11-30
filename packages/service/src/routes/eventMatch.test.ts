// @vitest-environment node
/**
 * #294: `receiveEvent` compiles the configured event schemas once per
 * loaded config, not on every webhook, and recompiles after a reload.
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const compiles = vi.hoisted(() => ({ count: 0 }));
/** The part of Ajv the route uses. */
interface Compiler {
  compile: (schema: object) => (body: unknown) => boolean;
}

vi.mock('ajv', async (importOriginal) => {
  const { default: Ajv } = await importOriginal<{
    default: new () => Compiler;
  }>();
  /** Ajv, counting compilations. */
  class CountingAjv implements Compiler {
    private readonly ajv = new Ajv();
    compile(schema: object) {
      compiles.count++;
      return this.ajv.compile(schema);
    }
  }
  return { default: CountingAjv };
});

const config = vi.hoisted((): { current: object } => ({ current: {} }));
vi.mock('../config/index.js', () => ({ getConfig: () => config.current }));

const enqueue = vi.hoisted(() => vi.fn());
vi.mock('../services/eventQueue.js', () => ({ enqueue }));
vi.mock('../services/eventLog.js', () => ({ logEvent: vi.fn() }));

const { eventHandlers } = await import('./event.js');

/** A loaded config with two events. */
const loadConfig = () => ({
  eventTimeoutMs: 1000,
  events: {
    github: {
      cmd: 'gh',
      schema: { type: 'object', required: ['repo'] },
    },
    jira: {
      cmd: 'jira',
      schema: { type: 'object', required: ['issue'] },
    },
  },
});

/** Send one webhook body. */
const receive = (body: Record<string, unknown>) =>
  (
    eventHandlers.receiveEvent as unknown as (req: {
      body: Record<string, unknown>;
    }) => Promise<{ body: unknown }>
  )({ body });

beforeEach(() => {
  compiles.count = 0;
  enqueue.mockReset();
  config.current = loadConfig();
});

describe('event schema compilation (#294)', () => {
  it('compiles each schema once, however many webhooks arrive', async () => {
    await receive({ repo: 'a' });
    await receive({ issue: 'X-1' });
    await receive({ other: true });
    expect(compiles.count).toBe(2);
    expect(enqueue.mock.calls.map((c) => c[0] as string)).toEqual([
      'github',
      'jira',
    ]);
  });

  it('compiles afresh after a config reload', async () => {
    await receive({ repo: 'a' });
    config.current = loadConfig();
    await receive({ repo: 'b' });
    expect(compiles.count).toBe(4);
  });
});
