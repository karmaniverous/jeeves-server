// @vitest-environment node
/**
 * The diagram render cache: keys that include a PlantUML include folder only
 * when the source reads files (#287), and the key-addressed store.
 */

import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import {
  cacheDiagramBuffer,
  diagramKey,
  getCachedDiagramBuffer,
  getOrRenderDiagram,
  includeDirOf,
  initDiagramCache,
} from './diagramCache.js';

const sha = (text: string) =>
  crypto.createHash('sha256').update(text).digest('hex');

const INCLUDING = '@startuml\n!include styles.iuml\nA -> B\n@enduml';
const PLAIN = '@startuml\nA -> B\n@enduml';

describe('includeDirOf and diagramKey (#287)', () => {
  const dirA = path.resolve('docs', 'a');
  const dirB = path.resolve('docs', 'b');

  it.each([
    ['!include', INCLUDING],
    ['!import', '@startuml\n!import lib\n@enduml'],
    ['%load_json', '@startjson\n%load_json("d.json")\n@endjson'],
  ])('depends on the folder for PlantUML using %s', (_name, source) => {
    expect(includeDirOf('plantuml', source, dirA)).toBe(dirA);
    expect(diagramKey('plantuml', source, dirA)).not.toBe(
      diagramKey('plantuml', source, dirB),
    );
  });

  it('keys an including source by folder and source', () => {
    expect(diagramKey('plantuml', INCLUDING, dirA)).toBe(
      sha(`plantuml\0${dirA}\0${INCLUDING}`),
    );
  });

  it('keeps the plain key for sources that read no files, Mermaid, or no folder', () => {
    expect(includeDirOf('plantuml', PLAIN, dirA)).toBeUndefined();
    expect(includeDirOf('mermaid', '%% !include x', dirA)).toBeUndefined();
    expect(includeDirOf('plantuml', INCLUDING)).toBeUndefined();
    expect(diagramKey('plantuml', PLAIN, dirA)).toBe(sha(`plantuml\0${PLAIN}`));
    expect(diagramKey('plantuml', PLAIN, dirA)).toBe(
      diagramKey('plantuml', PLAIN, dirB),
    );
    expect(diagramKey('mermaid', 'graph LR', dirA)).toBe(
      sha('mermaid\0graph LR'),
    );
  });

  it('resolves the folder, so two spellings share a key', () => {
    const spelled = `${dirA}${path.sep}..${path.sep}${path.basename(dirA)}`;
    expect(includeDirOf('plantuml', INCLUDING, spelled)).toBe(dirA);
    expect(diagramKey('plantuml', INCLUDING, spelled)).toBe(
      diagramKey('plantuml', INCLUDING, dirA),
    );
  });
});

describe('the key-addressed store', () => {
  let dir: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'diagram-cache-'));
    initDiagramCache(dir);
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('stores and reads bytes under <key>.<format>', () => {
    cacheDiagramBuffer('k1', Buffer.from('png-bytes'), 'png');
    expect(fs.existsSync(path.join(dir, 'k1.png'))).toBe(true);
    expect(getCachedDiagramBuffer('k1', 'png')?.toString()).toBe('png-bytes');
    expect(getCachedDiagramBuffer('k1', 'svg')).toBeNull();
  });

  it('renders once, then serves the cached text', async () => {
    const render = vi.fn(() => '<svg>1</svg>');
    expect(await getOrRenderDiagram('k2', render)).toBe('<svg>1</svg>');
    expect(await getOrRenderDiagram('k2', render)).toBe('<svg>1</svg>');
    expect(render).toHaveBeenCalledOnce();
  });

  it('caches nothing when the render fails, and re-renders an empty entry', async () => {
    expect(await getOrRenderDiagram('k3', () => null)).toBeNull();
    expect(fs.existsSync(path.join(dir, 'k3.svg'))).toBe(false);
    fs.writeFileSync(path.join(dir, 'k4.svg'), '');
    expect(await getOrRenderDiagram('k4', () => '<svg/>')).toBe('<svg/>');
  });

  it('logs and carries on when the cache cannot be written', () => {
    const error = vi
      .spyOn(console, 'error')
      .mockImplementation(() => undefined);
    fs.rmSync(dir, { recursive: true, force: true });
    cacheDiagramBuffer('k5', 'x', 'svg');
    expect(error).toHaveBeenCalledWith(
      '[diagramCache] write failed:',
      expect.any(String),
    );
    error.mockRestore();
  });
});
