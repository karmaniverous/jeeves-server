import { describe, expect, it } from 'vitest';

import { READ_TOOLS } from '../contracts/readTools.js';
import { hookInputs } from '../test/hookInputs.js';
import { INSTANCE } from '../test/hookPlugin.js';
import { fetchGuard, pathGuard, researcherGuard } from './guards.js';
import type { HookInput } from './input.js';
import { type ToolNameContext, toolPrefixes } from './toolNames.js';

const { local: LOCAL, connector: CONNECTOR } = toolPrefixes(INSTANCE.plugin);
const OTHER = 'mcp__plugin_jeeves-other-org_jeeves-other-org__';

const local: ToolNameContext = {
  plugin: INSTANCE.plugin,
  remote: false,
  ownNameSeen: false,
};
const cloud: ToolNameContext = { ...local, remote: true };

const call = (
  tool_name: string,
  tool_input: unknown = {},
  extra: Partial<HookInput> = {},
): HookInput => ({
  ...hookInputs.preToolUseGrep,
  tool_name,
  tool_input,
  ...extra,
});

const inResearcher = (tool: string) =>
  call(
    tool,
    {},
    { agent_id: 'a1', agent_type: 'jeeves-example-com:researcher' },
  );

describe('researcherGuard', () => {
  it.each([...READ_TOOLS])("allows the instance's read tool %s", (tool) => {
    expect(
      researcherGuard(inResearcher(`${LOCAL}${tool}`), INSTANCE, local),
    ).toEqual({ decision: 'allow' });
  });

  it.each([
    `${LOCAL}server_file_write`,
    `${LOCAL}server_path_delete`,
    `${OTHER}server_search`,
    'mcp__github__create_issue',
  ])('denies %s', (tool) => {
    expect(researcherGuard(inResearcher(tool), INSTANCE, local)).toEqual({
      decision: 'deny',
      reason:
        "The researcher is read-only: it may use only Jeeves (jeeves.example.com)'s read tools.",
    });
  });

  it('allows any Jeeves read tool in a cloud session before it has seen its own name', () => {
    expect(
      researcherGuard(inResearcher(`${OTHER}server_search`), INSTANCE, cloud),
    ).toEqual({ decision: 'allow' });
  });

  it.each([
    ['outside the researcher', call(`${LOCAL}server_file_write`)],
    [
      'in another subagent',
      call(`${LOCAL}server_file_write`, {}, { agent_type: 'Explore' }),
    ],
    ['for a tool that is not MCP', inResearcher('Bash')],
    [
      'for a call without a tool',
      { ...inResearcher(''), tool_name: undefined },
    ],
  ])('leaves the call alone %s', (_, input) => {
    expect(researcherGuard(input, INSTANCE, local)).toBeNull();
  });
});

describe('fetchGuard', () => {
  const denial = {
    decision: 'deny',
    reason: `Jeeves (jeeves.example.com) is read through its MCP tools, not fetched: use \`${LOCAL}server_file_content\`. To download a file, call \`server_download_link\` and fetch the link; or, where this session sends the MCP key, fetch \`/api/raw/<path>\`, or \`/api/export/<path>?format=pdf\` (or \`docx\`), with \`curl -f\` in a shell.`,
  };
  const page = 'https://jeeves.example.com/browse/j/a.md';
  const signed = 'https://jeeves.example.com/api/raw/j/a.pdf?k=abc&download=1';
  const upload = 'https://jeeves.example.com/api/upload/j/a.pdf?k=abc';
  const raw = 'https://jeeves.example.com/api/raw/j/a.pdf';
  const exported = 'https://jeeves.example.com/api/export/j/a.md?format=docx';
  const tools =
    'https://jeeves.example.com/jeeves-tools/jeeves-admin-0.13.0%2B1a2b3c4d.zip?k=abc&exp=1';

  it.each([
    call('WebFetch', { url: page }),
    call('WebFetch', { url: `${signed} ${page}` }),
    // WebFetch can't send the MCP key.
    call('WebFetch', { url: raw }),
    call('Bash', { command: `curl ${raw} ${page}` }),
    call('Bash', { command: `curl -T a.pdf ${upload.split('?')[0]}` }),
    call('Bash', { command: `curl -s ${page}` }),
    call('Bash', { command: `cd /tmp && wget "${page}"` }),
    call('Bash', { command: `curl ${signed} ${page}` }),
    call('Bash', { command: `/usr/bin/curl ${page}` }),
    call('Bash', { command: `curl.exe ${page}` }),
    call('PowerShell', { command: `Invoke-WebRequest -Uri ${page}` }),
    call('PowerShell', { command: `$r = IRM '${page}'` }),
    call('PowerShell', { command: `iwr ${page}` }),
    call('PowerShell', { command: `curl.exe ${page}` }),
    call('PowerShell', { command: `C:\\Tools\\wget.exe ${page}` }),
  ])('denies %j', (input) => {
    expect(fetchGuard(input, INSTANCE, local)).toEqual(denial);
  });

  it.each([
    call('Bash', { command: `curl -s "${signed}" -o a.pdf` }),
    call('Bash', { command: `curl -T a.pdf "${upload}"` }),
    call('Bash', { command: `curl -s "${tools}" -o jeeves-admin.zip` }),
    call('PowerShell', { command: `iwr '${signed}' -OutFile a.pdf` }),
    call('Bash', { command: `curl -fo a.pdf ${raw}` }),
    call('Bash', { command: `curl -fo a.docx "${exported}"` }),
    call('PowerShell', { command: `iwr '${exported}' -OutFile a.docx` }),
    call('Bash', { command: 'curl -s https://example.org/a' }),
    call('Bash', { command: `echo ${page}` }),
    call('Bash', { command: `curlish ${page}` }),
    call('PowerShell', { command: `Write-Output ${page}` }),
    call('WebFetch', { url: 'https://example.org/a' }),
    call('WebFetch', { url: signed }),
    call('WebFetch', { url: upload }),
    call('Read', { file_path: page }),
    call(''),
  ])('lets %j through', (input) => {
    expect(fetchGuard(input, INSTANCE, local)).toBeNull();
  });

  it('names the tool on the instance where its full name is unknown', () => {
    expect(
      fetchGuard(call('WebFetch', { url: page }), INSTANCE, cloud)?.reason,
    ).toContain('use `server_file_content` on Jeeves (jeeves.example.com)');
  });
});

describe('pathGuard', () => {
  it.each([
    [
      'server_path_delete',
      { path: 'j/old', userConfirmed: true },
      'Delete `j/old` on Jeeves (jeeves.example.com), and everything in it if it is a folder.',
    ],
    [
      'server_path_move',
      { path: 'j/a.md', destination: 'j/archive' },
      'Move `j/a.md` on Jeeves (jeeves.example.com) into `j/archive`.',
    ],
    [
      'server_path_move',
      { path: 'j/a.md', destination: 'j/archive', name: 'b.md' },
      'Move `j/a.md` on Jeeves (jeeves.example.com) into `j/archive` as `b.md`.',
    ],
    [
      'server_path_rename',
      { path: 'j/a.md', name: 'b.md' },
      'Rename `j/a.md` on Jeeves (jeeves.example.com) to `b.md`.',
    ],
  ])('asks before %s %j', (tool, input, reason) => {
    expect(pathGuard(call(`${LOCAL}${tool}`, input), INSTANCE, local)).toEqual({
      decision: 'ask',
      reason,
    });
  });

  it('lets a dry run through', () => {
    expect(
      pathGuard(
        call(`${LOCAL}server_path_delete`, { path: 'j/old', dryRun: true }),
        INSTANCE,
        local,
      ),
    ).toBeNull();
  });

  it('names the server, not this instance, for another Jeeves tool in a cloud session', () => {
    expect(
      pathGuard(
        call(`${OTHER}server_path_delete`, { path: 'j/old' }),
        INSTANCE,
        cloud,
      ),
    ).toEqual({
      decision: 'ask',
      reason:
        'Delete `j/old` on `plugin_jeeves-other-org_jeeves-other-org`, and everything in it if it is a folder.',
    });
  });

  it("asks for the connector's tool in a cloud session", () => {
    expect(
      pathGuard(
        call(`${CONNECTOR}server_path_delete`, { path: 'j/old' }),
        INSTANCE,
        { ...cloud, ownNameSeen: true },
      )?.decision,
    ).toBe('ask');
  });

  it.each([
    `${OTHER}server_path_delete`,
    `${LOCAL}server_path_copy`,
    `${LOCAL}server_file_write`,
    'Bash',
  ])('leaves %s alone', (tool) => {
    expect(pathGuard(call(tool, { path: 'j/a' }), INSTANCE, local)).toBeNull();
  });

  it('leaves a call without a tool alone', () => {
    expect(
      pathGuard(
        { ...hookInputs.preToolUseGrep, tool_name: undefined },
        INSTANCE,
        local,
      ),
    ).toBeNull();
  });
});
