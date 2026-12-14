// @vitest-environment node
/**
 * Event matching: the configured schemas compile once per loaded config,
 * not on every webhook, and afresh after a reload (#294); an insider's
 * event matches only insider routes and a webhook only the others
 * (Decision 171).
 */

import { beforeEach, describe, expect, it, vi } from 'vitest';

const compiles = vi.hoisted(() => ({ count: 0 }));
/** The part of Ajv the matcher uses. */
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

const { matchEvent, transformBody } = await import('./eventMatch.js');

/** A loaded config with two webhook routes and two insider routes. */
const loadConfig = () => ({
  eventTimeoutMs: 1000,
  events: {
    github: { cmd: 'gh', schema: { type: 'object', required: ['repo'] } },
    jira: {
      cmd: 'jira',
      schema: { type: 'object', required: ['issue'] },
      timeoutMs: 5,
      insiders: false,
    },
    transcript: {
      cmd: 'drain',
      schema: { type: 'object', required: ['repo'] },
      insiders: true,
    },
    record: {
      cmd: 'file',
      schema: { type: 'object', required: ['title'] },
      insiders: true,
    },
  },
});

beforeEach(() => {
  compiles.count = 0;
  config.current = loadConfig();
});

describe('event schema compilation (#294)', () => {
  it('compiles each schema once, however many events arrive', () => {
    matchEvent({ repo: 'a' }, false);
    matchEvent({ issue: 'X-1' }, false);
    matchEvent({ title: 't' }, true);
    matchEvent({ other: true }, false);
    expect(compiles.count).toBe(4);
  });

  it('compiles afresh after a config reload', () => {
    matchEvent({ repo: 'a' }, false);
    config.current = loadConfig();
    matchEvent({ repo: 'b' }, false);
    expect(compiles.count).toBe(8);
  });
});

describe('insider routes (Decision 171)', () => {
  it.each([
    [
      'a webhook, to the first webhook route it fits',
      { repo: 'a' },
      false,
      'github',
    ],
    [
      'a webhook, to a route marked insiders: false',
      { issue: 'X' },
      false,
      'jira',
    ],
    ['a webhook, never to an insider route', { title: 't' }, false, null],
    [
      "an insider's event, to an insider route",
      { repo: 'a' },
      true,
      'transcript',
    ],
    [
      "an insider's event, to the insider route it fits",
      { title: 't' },
      true,
      'record',
    ],
    [
      "an insider's event, never to a webhook route",
      { issue: 'X' },
      true,
      null,
    ],
  ])('matches %s', (_case, body, fromInsider, name) => {
    expect(matchEvent(body, fromInsider)?.name ?? null).toBe(name);
  });

  it("gives the route's command and timeout, else eventTimeoutMs", () => {
    expect(matchEvent({ issue: 'X' }, false)).toEqual({
      name: 'jira',
      cmd: 'jira',
      map: undefined,
      timeoutMs: 5,
    });
    expect(matchEvent({ repo: 'a' }, true)?.timeoutMs).toBe(1000);
  });
});

describe('transformBody', () => {
  it('returns the body as is without a map', async () => {
    const body = { a: 1 };
    await expect(transformBody(body)).resolves.toBe(body);
  });

  it('applies the map', async () => {
    await expect(
      transformBody(
        { a: { b: 2 } },
        { x: { $: { method: '$.lib._.get', params: ['$.input', 'a.b'] } } },
      ),
    ).resolves.toEqual({ x: 2 });
  });
});
