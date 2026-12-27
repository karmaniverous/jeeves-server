/**
 * The values the fixtures share: one instance (`jeeves.johngalt.id`), one insider, one session and one record id, so fixtures on both sides of a contract describe the same events.
 *
 * @packageDocumentation
 */

/** The instance's public URL. */
export const PUBLIC_URL = 'https://jeeves.johngalt.id';

/** Its public host. */
export const PUBLIC_HOST = 'jeeves.johngalt.id';

/** Its plugin name. */
export const PLUGIN = 'jeeves-johngalt-id';

/** The insider who sends. */
export const INSIDER = 'ann@example.com';

/** Another insider, named as a cloud session's participant. */
export const PARTICIPANT = 'bob@example.com';

/** A session id. */
export const SESSION_ID = '7f1c2a9e-3b4d-4e5f-8a6b-1c2d3e4f5a6b';

/** The session that started it. */
export const PARENT_SESSION_ID = '2d5b8f70-6c1e-4b3a-9f42-8e7d6c5b4a39';

/** A claude.ai project's id. */
export const PROJECT = 'chan_01AbCdEfGhIjKlMnOpQrStUv';

/** A subagent id. */
export const AGENT_ID = 'a9f3c21e07b4d5e6';

/** A record id. */
export const RECORD_ID = '0b9e6c4a-5d3f-4a2b-9c8d-7e6f5a4b3c2d';

/** When the instance received an event. */
export const RECEIVED_AT = '2026-12-14T05:30:00.123Z';

/** When a pass issued then runs out: seven days on. */
export const PASS_EXPIRES_AT = '2026-12-21T05:30:00.123Z';

/** The instance plugin's client claim. */
export const PLUGIN_CLIENT = {
  /** The instance's own plugin. */
  name: PLUGIN,
  /** The package version, then the build's hash. */
  version: '0.1.0+1a2b3c4d',
} as const;

/** The skills plugin's client claim. */
export const SKILLS_CLIENT = {
  /** The plugin every instance shares. */
  name: 'jeeves-skills',
  /** The same package version as the instance's plugin, with its own hash. */
  version: '0.1.0+5e6f7a8b',
} as const;

/** A complete JSONL log line, as Claude Code writes one. */
export const LOG_LINE = JSON.stringify({
  type: 'user',
  uuid: '3c4d5e6f-7a8b-4c9d-8e0f-1a2b3c4d5e6f',
  timestamp: '2026-12-14T05:29:59.001Z',
  sessionId: SESSION_ID,
  cwd: '/home/user/jeeves-server',
  origin: { kind: 'human' },
  message: { role: 'user', content: 'Where is the 3.20.0 spec?' },
});
