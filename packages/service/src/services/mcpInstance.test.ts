// @vitest-environment node
/**
 * The MCP text about this instance: the instructions' first line names `branding.name` and the public host; the orientation file is `server_guide`'s This instance section, read on every call, and left out (with a warning) when missing or empty.
 */

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { instanceLine, orientationSection } from './mcpInstance.js';

let dir: string;

beforeAll(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'jeeves-mcp-instance-'));
});

afterAll(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

const logger = () => ({ info: vi.fn(), warn: vi.fn() });

describe('instanceLine', () => {
  it.each([
    [
      { branding: { name: 'Acme' }, publicUrl: 'https://jeeves.acme.test/' },
      'This connector is Acme (jeeves.acme.test).',
    ],
    [
      { branding: { name: 'Acme' }, publicUrl: 'https://acme.test:8443/j' },
      // The host without its port, as the plugin's publicHost.
      'This connector is Acme (acme.test).',
    ],
    [{ branding: { name: 'Acme' } }, 'This connector is Acme.'],
    [{}, 'This connector is Jeeves Server.'],
  ])('%j', (instance, line) => {
    expect(instanceLine(instance)).toBe(line);
  });
});

describe('orientationSection', () => {
  it('is the file under the This instance heading, read on every call', async () => {
    const file = path.join(dir, 'orientation.md');
    fs.writeFileSync(file, '\nThe corpus holds project notes.\n');
    const instance = { claude: { orientationFile: file } };
    expect(await orientationSection(instance, logger())).toBe(
      '## This instance\n\nThe corpus holds project notes.',
    );
    fs.writeFileSync(file, 'Changed.');
    expect(await orientationSection(instance, logger())).toBe(
      '## This instance\n\nChanged.',
    );
  });

  it('is nothing with no file configured, or an empty one', async () => {
    const empty = path.join(dir, 'empty.md');
    fs.writeFileSync(empty, '  \n');
    const log = logger();
    expect(await orientationSection({}, log)).toBeUndefined();
    expect(
      await orientationSection({ claude: { orientationFile: empty } }, log),
    ).toBeUndefined();
    expect(log.warn).not.toHaveBeenCalled();
  });

  it('is left out, with a warning, when the file is unreadable', async () => {
    const log = logger();
    const missing = path.join(dir, 'missing.md');
    expect(
      await orientationSection({ claude: { orientationFile: missing } }, log),
    ).toBeUndefined();
    expect(log.warn).toHaveBeenCalledWith(expect.stringContaining(missing));
  });
});
