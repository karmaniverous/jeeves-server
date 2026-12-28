import { describe, expect, it } from 'vitest';
import type { z } from 'zod';

import * as fixtures from './fixtures/index.js';
import {
  adminInstanceFileSchema,
  claudeStatusSchema,
  eventAnswerSchema,
  filedEnvelopeSchema,
  instanceFileSchema,
  isTranscriptAck,
  marketplaceSchema,
  passRequestSchema,
  passSchema,
  recordAnswerSchema,
  recordEventSchema,
  recordInputSchema,
  sessionSharingSchema,
  sharingAnswerSchema,
  sharingInputSchema,
  stateFileSchema,
  stdinEventSchema,
  transcriptBatchSchema,
  transcriptChunkSchema,
} from './index.js';

interface FixtureSet {
  valid: Record<string, unknown>;
  invalid: Record<string, unknown>;
}

/**
 * The path of the issue each invalid fixture must raise (dot-joined; `''` is
 * the object itself), so a fixture can't pass for another reason.
 */
const reasons: Record<string, Record<string, string>> = {
  'instance file': {
    sharingFalse: 'sharing',
    unknownVersion: 'v',
    trailingSlash: 'publicUrl',
    httpUrl: 'publicUrl',
    queryUrl: 'publicUrl',
    fragmentUrl: 'publicUrl',
    skillsAsPlugin: 'plugin',
    badPluginName: 'plugin',
    longDescription: 'description',
  },
  'admin instance file': {
    unknownVersion: 'v',
    otherPlugin: 'plugin',
    fileOutside: 'tools.file',
  },
  'claude status': {
    adminWithoutTools: 'admin.tools',
    adminAsPlugin: 'plugin.name',
    wrongSkillsName: 'skills.name',
    missingPlugin: 'plugin',
    skillsAsPlugin: 'plugin.name',
  },
  marketplace: {
    entryWithVersion: 'plugins.0',
    httpArchive: 'plugins.0.source.url',
    shortSha: 'plugins.0.source.sha256',
    upperCaseSha: 'plugins.0.source.sha256',
    nameMismatch: '',
    namedSkills: 'name',
    skillsMissing: '',
  },
  'state file': {
    unknownVersion: 'v',
    negativeOffset: 'logs.main.acked',
    unknownField: '',
  },
  'session sharing': { unknownVersion: 'v', twoChosen: 'chosen' },
  'transcript chunk': {
    unknownVersion: 'v',
    unknownType: 'type',
    backwards: 'endOffset',
    partWithTwoLines: 'lines',
    partIndexOutOfRange: 'part',
    badKeyVia: 'keyVia',
    skillsClient: 'client.name',
    identityInBody: '',
    tooLarge: '',
  },
  'transcript batch': {
    withoutMessages: 'messages',
    personInBatch: '',
    emptyText: 'messages.0.text',
  },
  'event answer': {
    missing: 'matched',
    emptyName: 'matched',
    storedWhileOff: 'matched',
    passWithoutEnd: 'pass.expiresAt',
  },
  'sharing input': {
    withoutSession: 'session',
    projectAlone: 'session',
    longProject: 'project',
    sessionSetWithoutSession: 'session',
    projectSetWithoutProject: 'project',
    sessionSetToAsk: 'set.sharing',
    unknownLevel: 'set.level',
    unknownField: '',
  },
  'sharing answer': {
    ticketWhileOff: 'ticket',
    onWithoutLevel: 'level',
    askWithLevel: 'level',
    withoutTell: 'tell',
    unknownState: 'sharing',
    httpUrl: 'publicUrl',
  },
  'pass request': { withoutTicket: 'ticket', personInBody: '' },
  'pass answer': { withoutEnd: 'expiresAt', emptyPass: 'pass' },
  'record input': {
    notUuid: 'recordId',
    longTitle: 'title',
    largeBody: 'body',
    wrongClient: 'client.name',
  },
  'record event': { unknownVersion: 'v', secondsOnly: 'receivedAt' },
  'record answer': { otherRoute: 'matched' },
  'stdin event': {
    withoutIdentity: 'identity',
    withoutReceivedAt: 'receivedAt',
    unknownVia: 'identity.via',
    unknownType: 'type',
    unknownVersion: 'v',
    partWithTwoLines: 'lines',
    clientWithExtraKey: 'identity.client',
  },
  'filed envelope': {
    unknownVersion: 'v',
    unknownRule: 'metadata.participantRule',
  },
};

/** Every issue's path, a union's branches included. */
const issuePaths = (issues: readonly z.core.$ZodIssue[]): string[] =>
  issues.flatMap((issue) => [
    issue.path.join('.'),
    ...(issue.code === 'invalid_union'
      ? issue.errors.flatMap((branch) => issuePaths(branch))
      : []),
  ]);

const contracts: [string, z.ZodType, FixtureSet][] = [
  ['instance file', instanceFileSchema, fixtures.instanceFile],
  ['admin instance file', adminInstanceFileSchema, fixtures.adminInstanceFile],
  ['claude status', claudeStatusSchema, fixtures.claudeStatus],
  ['marketplace', marketplaceSchema, fixtures.marketplace],
  ['state file', stateFileSchema, fixtures.stateFile],
  ['session sharing', sessionSharingSchema, fixtures.sessionSharing],
  ['transcript chunk', transcriptChunkSchema, fixtures.transcriptChunk],
  ['transcript batch', transcriptBatchSchema, fixtures.transcriptBatch],
  ['event answer', eventAnswerSchema, fixtures.eventAnswer],
  ['sharing input', sharingInputSchema, fixtures.sharingInput],
  ['sharing answer', sharingAnswerSchema, fixtures.sharingAnswer],
  ['pass request', passRequestSchema, fixtures.passRequest],
  ['pass answer', passSchema, fixtures.passAnswer],
  ['record input', recordInputSchema, fixtures.recordInput],
  ['record event', recordEventSchema, fixtures.recordEvent],
  ['record answer', recordAnswerSchema, fixtures.recordAnswer],
  ['stdin event', stdinEventSchema, fixtures.stdinEvent],
  ['filed envelope', filedEnvelopeSchema, fixtures.filedEnvelope],
];

describe.each(contracts)('%s', (contract, schema, set) => {
  it.each(Object.entries(set.valid))('accepts %s', (_case, value) => {
    expect(schema.safeParse(value).error).toBeUndefined();
  });

  it.each(Object.entries(set.invalid))('refuses %s', (name, value) => {
    const { error } = schema.safeParse(value);
    expect(error).toBeDefined();
    expect(issuePaths(error?.issues ?? [])).toContain(reasons[contract][name]);
  });
});

describe('isTranscriptAck', () => {
  it.each([
    [{ matched: 'claude-transcript' }, true],
    [{ matched: 'claude-record' }, false],
    [{ matched: 'jira' }, false],
    [{ matched: null }, false],
  ])('%j acknowledges: %s', (answer, acked) => {
    expect(isTranscriptAck(answer)).toBe(acked);
  });
});

describe('stdin events', () => {
  it('keeps a record a record and a chunk a chunk', () => {
    const record = stdinEventSchema.parse(
      fixtures.stdinEvent.valid.recordByMcpKey,
    );
    const chunk = stdinEventSchema.parse(fixtures.stdinEvent.valid.transcript);
    expect(record.type).toBe('jeeves.claude.record');
    expect(chunk.type).toBe('jeeves.claude.transcript');
  });

  it('takes a chunk the server accepted whatever its size', () => {
    const { tooLarge } = fixtures.transcriptChunk.invalid;
    const { identity, receivedAt } = fixtures.stdinEvent.valid.transcript;
    expect(
      stdinEventSchema.safeParse({ ...tooLarge, identity, receivedAt }).success,
    ).toBe(true);
  });
});

describe('fixture values', () => {
  it('describe one instance across the fixtures', () => {
    const { instance } = fixtures.instanceFile.valid;
    const { status } = fixtures.claudeStatus.valid;
    const { marketplace } = fixtures.marketplace.valid;
    expect(status.publicHost).toBe(instance.publicHost);
    expect(marketplace.name).toBe(instance.plugin);
    expect(status.marketplaceUrl).toBe(
      `${instance.publicUrl}/claude/marketplace.json`,
    );
    for (const entry of marketplace.plugins)
      expect(entry.source.url.startsWith(`${instance.publicUrl}/claude/`)).toBe(
        true,
      );
  });

  it('count a chunk from its offset to the end of its last line', () => {
    const { main } = fixtures.transcriptChunk.valid;
    const bytes = new TextEncoder().encode(`${main.lines.join('\n')}\n`).length;
    expect(main.endOffset - main.offset).toBe(bytes);
  });
});
