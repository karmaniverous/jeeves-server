import { describe, expect, it } from 'vitest';

import { filled } from '../test/filled.js';
import { INSTANCE } from '../test/hookPlugin.js';
import { corpusNote, reminderText, threadLine } from './grounding.js';
import { TEMPLATES } from './text.js';

const local = { plugin: INSTANCE.plugin, remote: false, ownNameSeen: false };
const cloud = { ...local, remote: true };
const LOCAL_SEARCH = `\`mcp__plugin_${INSTANCE.plugin}_${INSTANCE.plugin}__server_search\``;
const multiline = { ...INSTANCE, description: 'Line one.\nLine two.' };
const name = INSTANCE.displayName;

describe('corpusNote', () => {
  it('names the search tool in full and quotes the description', () => {
    expect(corpusNote(multiline, local)).toBe(
      filled(TEMPLATES.corpus, {
        name,
        search: LOCAL_SEARCH,
        description: '> Line one.\n> Line two.',
      }),
    );
  });

  it("names the tool by the instance until a cloud session has seen the connector's name", () => {
    expect(corpusNote(INSTANCE, cloud)).toBe(
      filled(TEMPLATES.corpus, {
        name,
        search: `\`server_search\` on ${name}`,
        description: '> A test corpus.',
      }),
    );
  });
});

describe('threadLine', () => {
  it('gives the thread id', () => {
    expect(threadLine('abc')).toBe(filled(TEMPLATES.thread, { thread: 'abc' }));
  });
});

describe('reminderText', () => {
  it('names the tool called and the search tool, and quotes the description', () => {
    expect(reminderText(INSTANCE, local, 'Grep')).toBe(
      filled(TEMPLATES.reminder, {
        search: LOCAL_SEARCH,
        description: '> A test corpus.',
        tool: 'Grep',
      }),
    );
  });
});
