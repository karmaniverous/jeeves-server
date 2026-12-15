import { describe, expect, it } from 'vitest';

import { INSTANCE } from '../test/hookPlugin.js';
import { corpusNote, reminderText, threadLine } from './grounding.js';

const local = { plugin: INSTANCE.plugin, remote: false, ownNameSeen: false };
const cloud = { ...local, remote: true };
const LOCAL_SEARCH = `mcp__plugin_${INSTANCE.plugin}_${INSTANCE.plugin}__server_search`;
const multiline = { ...INSTANCE, description: 'Line one.\nLine two.' };

describe('corpusNote', () => {
  it('names the search tool in full, quotes the description and says to search first', () => {
    expect(corpusNote(multiline, local)).toBe(
      [
        `Jeeves (jeeves.example.com) is connected, and its files are writable. Its \`${LOCAL_SEARCH}\` searches a document corpus by meaning. Its description:`,
        '',
        '> Line one.',
        '> Line two.',
        '',
        'When you look for anything it may hold, search it first.',
      ].join('\n'),
    );
  });

  it("names the tool by the instance until a cloud session has seen the connector's name", () => {
    expect(corpusNote(INSTANCE, cloud)).toContain(
      'Its `server_search` on Jeeves (jeeves.example.com) searches',
    );
  });
});

describe('threadLine', () => {
  it('gives the thread id', () => {
    expect(threadLine('abc')).toBe(
      "This session's thread id, for `jeeves-record`: `abc`.",
    );
  });
});

describe('reminderText', () => {
  it('follows the spec text', () => {
    expect(reminderText(INSTANCE, local, 'Grep')).toBe(
      [
        `\`${LOCAL_SEARCH}\` searches a document corpus by meaning. Its description:`,
        '',
        '> A test corpus.',
        '',
        `If what you were looking for with \`Grep\` could also be there, search with \`${LOCAL_SEARCH}\` next.`,
      ].join('\n'),
    );
  });
});
