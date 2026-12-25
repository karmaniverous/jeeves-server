/**
 * Wire compatibility: every scenario's reply from the current code must match
 * what the branch base sent (`wire-baseline.json`, recorded by
 * `npm run wire:capture`), unless `departures.ts` lists it with the decision
 * that allows the change and pins the new reply by hash. A reply that shows
 * the running config may carry settings the recording lacks; the settings it
 * records must still answer the same, unless a departure lists them as
 * retired. Never edit the baseline to make this pass.
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';

import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { WIRE_DEPARTURES } from '../test/wire/departures.js';
import { WIRE_SCENARIOS } from '../test/wire/scenarios.js';
import { startWireApp, type WireApp } from '../test/wire/wireApp.js';
import { runScenario } from '../test/wire/wireRun.js';
import type { WireRecord } from '../test/wire/wireTypes.js';

const baseline = JSON.parse(
  readFileSync(
    new URL('../test/wire/wire-baseline.json', import.meta.url),
    'utf8',
  ),
) as Record<string, WireRecord>;

const configReplies = WIRE_SCENARIOS.filter((s) => s.showsConfig);
const unchanged = WIRE_SCENARIOS.filter(
  (s) => !s.showsConfig && !WIRE_DEPARTURES[s.name],
);
const departing = WIRE_SCENARIOS.flatMap((s) => {
  const departure = WIRE_DEPARTURES[s.name];
  return departure && 'recordSha256' in departure
    ? [{ scenario: s, departure }]
    : [];
});

/** The settings a config reply may leave out, by its departure. */
const retiredFrom = (name: string): readonly string[] => {
  const departure = WIRE_DEPARTURES[name];
  return departure && 'retired' in departure ? departure.retired : [];
};

/**
 * Leave one setting out of a config.
 *
 * @param config - The config, or a block of it.
 * @param setting - The setting's keys, outermost first.
 * @returns A copy without it.
 */
const without = (config: object, [key, ...rest]: string[]): object =>
  Object.fromEntries(
    Object.entries(config).flatMap(([k, v]: [string, unknown]) => {
      if (k !== key) return [[k, v]];
      return rest.length > 0 ? [[k, without(v as object, rest)]] : [];
    }),
  );

let wire: WireApp;

beforeAll(async () => {
  wire = await startWireApp();
});

afterAll(async () => {
  await wire.close();
});

describe('wire baseline', () => {
  it('records every scenario, and only scenarios, once', () => {
    const names = WIRE_SCENARIOS.map((s) => s.name);
    expect(new Set(names).size).toBe(names.length);
    expect(Object.keys(baseline).sort()).toEqual([...names].sort());
    expect(names).toEqual(expect.arrayContaining(Object.keys(WIRE_DEPARTURES)));
    // Each is replayed by exactly one of the tests below.
    expect(
      [...unchanged, ...configReplies, ...departing.map((d) => d.scenario)]
        .map((s) => s.name)
        .sort(),
    ).toEqual([...names].sort());
  });

  it.for(unchanged)('$name', async (scenario) => {
    expect(await runScenario(wire, scenario)).toEqual(baseline[scenario.name]);
  });

  it.for(configReplies)(
    '$name: every recorded setting that is not retired',
    async (scenario) => {
      const { body, ...rest } = await runScenario(wire, scenario);
      const { body: baseBody, ...baseRest } = baseline[scenario.name];
      expect(rest).toEqual(baseRest);
      const settings = JSON.parse(body ?? '') as object;
      let expected = JSON.parse(baseBody ?? '') as object;
      for (const setting of retiredFrom(scenario.name)) {
        expect(expected).toHaveProperty(setting);
        expect(settings).not.toHaveProperty(setting);
        expected = without(expected, setting.split('.'));
      }
      expect(settings).toMatchObject(expected);
    },
  );

  it.for(departing)(
    '$scenario.name departs as approved',
    async ({ scenario, departure }) => {
      const record = await runScenario(wire, scenario);
      expect(record).not.toEqual(baseline[scenario.name]);
      expect(record.status).toBe(departure.status);
      const code = record.body?.startsWith('{')
        ? (JSON.parse(record.body) as { code?: unknown }).code
        : undefined;
      expect(code).toBe(departure.code);
      expect(
        createHash('sha256').update(JSON.stringify(record)).digest('hex'),
      ).toBe(departure.recordSha256);
    },
  );
});
