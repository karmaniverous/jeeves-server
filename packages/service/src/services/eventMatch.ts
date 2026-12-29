/**
 * Matching a `/event` body to a configured event route, and its `map`: each loaded `events` config's schemas compiled once (#294), the first route whose schema accepts the body among those of its side (insider routes for an insider's event, the others for a webhook, Decision 171), and the JsonMap transform. Reads config; no other I/O.
 *
 * @packageDocumentation
 */

import {
  type Json,
  JsonMap,
  type JsonMapLib,
  type JsonMapMap,
} from '@karmaniverous/jsonmap';
import Ajv from 'ajv';
import * as _ from 'radash';

import { getConfig } from '../config/index.js';

type EventsConfig = ReturnType<typeof getConfig>['events'];
type EventConfig = EventsConfig[string];

/** A configured event with its compiled schema. */
interface CompiledEvent {
  name: string;
  eventConfig: EventConfig;
  validate: (body: unknown) => boolean;
}

/** The route a body matched. */
export interface EventMatch {
  /** The route's name. */
  name: string;
  /** Its command. */
  cmd: string;
  /** Its JsonMap, if any. */
  map?: JsonMapMap;
  /** Its timeout (the route's, else `eventTimeoutMs`). */
  timeoutMs: number;
}

/**
 * Compiled schemas per loaded `events` config: compiled once, on the first
 * event after a config load, not on every webhook (#294). A reloaded config
 * is a new object, so its schemas compile afresh and the old ones (with
 * their Ajv instance) are collected.
 */
const compiledByConfig = new WeakMap<EventsConfig, CompiledEvent[]>();

/** The compiled events of a loaded `events` config. */
function compiledEvents(events: EventsConfig): CompiledEvent[] {
  let compiled = compiledByConfig.get(events);
  if (!compiled) {
    const ajv = new Ajv();
    compiled = Object.entries(events).map(([name, eventConfig]) => ({
      name,
      eventConfig,
      validate: ajv.compile(eventConfig.schema),
    }));
    compiledByConfig.set(events, compiled);
  }
  return compiled;
}

/**
 * The first route of the body's side whose schema accepts it: an insider's
 * event (an MCP key in `X-Jeeves-Event-Key`, or a record) matches only routes with
 * `insiders: true`, and a webhook only the others (Decision 171; plugin
 * spec Decision 49).
 *
 * @param body - The body.
 * @param fromInsider - Whether an insider sent it.
 * @returns The route, or null.
 */
export function matchEvent(
  body: Record<string, unknown>,
  fromInsider: boolean,
): EventMatch | null {
  const { events, eventTimeoutMs } = getConfig();
  for (const { name, eventConfig, validate } of compiledEvents(events)) {
    if ((eventConfig.insiders ?? false) !== fromInsider) continue;
    if (validate(body))
      return {
        name,
        cmd: eventConfig.cmd,
        map: eventConfig.map as JsonMapMap | undefined,
        timeoutMs: eventConfig.timeoutMs ?? eventTimeoutMs,
      };
  }
  return null;
}

/**
 * Transform a body with its route's JsonMap, radash available as `$.lib._`.
 *
 * @param body - The body.
 * @param map - The map; without one the body is returned as is.
 * @returns The transformed body.
 */
export async function transformBody(
  body: Record<string, unknown>,
  map?: JsonMapMap,
): Promise<Record<string, unknown>> {
  if (!map) return body;
  // The parsed body is JSON, and lodash is a library a map may name.
  const [lodash, json]: [unknown, unknown] = [_, body];
  const mapper = new JsonMap(map, { _: lodash as JsonMapLib });
  const result = await mapper.transform(json as Json);
  return result as Record<string, unknown>;
}
