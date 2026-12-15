import { describe, expect, it } from 'vitest';

import { type HookEnv, readSettings } from './settings.js';

const DEFAULTS = {
  shareTranscripts: false,
  transcriptProjects: [],
  mcpKey: null,
};

describe('readSettings', () => {
  it.each<[string, HookEnv, object]>([
    ['nothing set: the defaults, locally', {}, { remote: false, ...DEFAULTS }],
    [
      'the plugin options, locally',
      {
        CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true',
        CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS:
          '["/home/ann/work", " ", "/srv/**"]',
        CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
        JEEVES_SHARE_TRANSCRIPTS: 'false',
        JEEVES_TRANSCRIPT_PROJECTS: '/elsewhere',
      },
      {
        remote: false,
        shareTranscripts: true,
        transcriptProjects: ['/home/ann/work', '/srv/**'],
        mcpKey: 'key-1',
      },
    ],
    [
      'the variables where no option is set, locally',
      {
        CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: '',
        JEEVES_SHARE_TRANSCRIPTS: 'YES',
        JEEVES_TRANSCRIPT_PROJECTS: '/a, /b ,,',
      },
      {
        remote: false,
        shareTranscripts: true,
        transcriptProjects: ['/a', '/b'],
        mcpKey: null,
      },
    ],
    [
      'an option that is not JSON as a comma list, locally',
      {
        CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '/home/ann/work, /srv',
        JEEVES_TRANSCRIPT_PROJECTS: '/a',
      },
      {
        remote: false,
        ...DEFAULTS,
        transcriptProjects: ['/home/ann/work', '/srv'],
      },
    ],
    [
      'a blank option or key as unset, locally',
      {
        CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '  ',
        CLAUDE_PLUGIN_OPTION_MCP_KEY: ' ',
        JEEVES_TRANSCRIPT_PROJECTS: '/a',
      },
      { remote: false, ...DEFAULTS, transcriptProjects: ['/a'] },
    ],
    [
      'JSON that is no array of strings: the variable, locally',
      {
        CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/a", 1]',
        JEEVES_TRANSCRIPT_PROJECTS: '/b',
      },
      { remote: false, ...DEFAULTS, transcriptProjects: ['/b'] },
    ],
    [
      'only the variables in a cloud session, never an option or the key',
      {
        CLAUDE_CODE_REMOTE: 'true',
        CLAUDE_PLUGIN_OPTION_SHARE_TRANSCRIPTS: 'true',
        CLAUDE_PLUGIN_OPTION_TRANSCRIPT_PROJECTS: '["/x"]',
        CLAUDE_PLUGIN_OPTION_MCP_KEY: 'key-1',
        JEEVES_TRANSCRIPT_PROJECTS: '/home/user/repo,/srv/*',
      },
      {
        remote: true,
        shareTranscripts: false,
        transcriptProjects: ['/home/user/repo', '/srv/*'],
        mcpKey: null,
      },
    ],
    [
      'sharing on by its variable in a cloud session',
      { CLAUDE_CODE_REMOTE: '1', JEEVES_SHARE_TRANSCRIPTS: ' on ' },
      { remote: true, ...DEFAULTS, shareTranscripts: true },
    ],
    [
      'an empty CLAUDE_CODE_REMOTE as local',
      { CLAUDE_CODE_REMOTE: ' ', JEEVES_SHARE_TRANSCRIPTS: 'nope' },
      { remote: false, ...DEFAULTS },
    ],
  ])('%s', (_, env, expected) => {
    expect(readSettings(env)).toEqual(expected);
  });
});
