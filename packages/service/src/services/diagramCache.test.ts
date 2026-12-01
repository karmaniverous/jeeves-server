// @vitest-environment node
/**
 * The diagram render cache: PlantUML keys include the folder it renders in
 * (#287), every key the renderer version (Decision 54), and the
 * key-addressed store.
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
  policyKey,
  policyKeys,
} from './diagramCache.js';
import { RENDERER_VERSION } from './rendererVersion.js';

const sha = (text: string) =>
  crypto.createHash('sha256').update(text).digest('hex');

const INCLUDING = '@startuml\n!include styles.iuml\nA -> B\n@enduml';
const PLAIN = '@startuml\nA -> B\n@enduml';

describe('includeDirOf and diagramKey (#287)', () => {
  const dirA = path.resolve('docs', 'a');
  const dirB = path.resolve('docs', 'b');

  it.each([
    ['!include', INCLUDING],
    ['<img:…>', '@startuml\nA : <img:logo.png>\n@enduml'],
    ['!theme … from', '@startuml\n!theme x from ./themes\n@enduml'],
    ['nothing at all', PLAIN],
  ])('keys PlantUML using %s by its folder', (_name, source) => {
    expect(includeDirOf('plantuml', dirA)).toBe(dirA);
    expect(diagramKey('plantuml', source, dirA)).toBe(
      sha(`plantuml\0${RENDERER_VERSION}\0${dirA}\0${source}`),
    );
    expect(diagramKey('plantuml', source, dirA)).not.toBe(
      diagramKey('plantuml', source, dirB),
    );
  });

  it('keeps the plain key for Mermaid, or without a folder', () => {
    expect(includeDirOf('mermaid', dirA)).toBeUndefined();
    expect(includeDirOf('plantuml')).toBeUndefined();
    expect(diagramKey('plantuml', INCLUDING)).toBe(
      sha(`plantuml\0${RENDERER_VERSION}\0${INCLUDING}`),
    );
    expect(diagramKey('mermaid', 'graph LR', dirA)).toBe(
      sha(`mermaid\0${RENDERER_VERSION}\0graph LR`),
    );
  });

  it('resolves the folder, so two spellings share a key', () => {
    const spelled = `${dirA}${path.sep}..${path.sep}${path.basename(dirA)}`;
    expect(includeDirOf('plantuml', spelled)).toBe(dirA);
    expect(diagramKey('plantuml', INCLUDING, spelled)).toBe(
      diagramKey('plantuml', INCLUDING, dirA),
    );
  });
});

describe('before the cache is initialised', () => {
  it('misses every read and stores nothing', async () => {
    vi.resetModules();
    const fresh = await import('./diagramCache.js');
    fresh.cacheDiagramBuffer('k0', 'x', 'svg');
    expect(fresh.getCachedDiagramBuffer('k0', 'svg')).toBeNull();
    expect(fresh.getDiagramCacheDir()).toBeNull();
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

  it('never stores an empty buffer, and reads an empty entry as a miss (#328)', () => {
    cacheDiagramBuffer('k6', Buffer.alloc(0), 'pdf');
    expect(fs.existsSync(path.join(dir, 'k6.pdf'))).toBe(false);
    // An empty PDF an earlier version cached is not served again.
    fs.writeFileSync(path.join(dir, 'k7.pdf'), '');
    expect(getCachedDiagramBuffer('k7', 'pdf')).toBeNull();
  });

  it('never serves a render cached under a key without the renderer version', async () => {
    // The key 3.16 used: a render from before the sanitizer and Mermaid's
    // SVG labels (Decision 54).
    fs.writeFileSync(
      path.join(dir, `${sha('mermaid\0graph LR')}.svg`),
      '<svg>old</svg>',
    );
    const render = vi.fn(() => '<svg>new</svg>');
    expect(
      await getOrRenderDiagram(diagramKey('mermaid', 'graph LR'), render),
    ).toBe('<svg>new</svg>');
    expect(render).toHaveBeenCalledOnce();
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

describe('policyKey', () => {
  const key = diagramKey('plantuml', INCLUDING, '/docs');

  it('keeps the key of Mermaid and of unrestricted PlantUML', () => {
    expect(policyKey(key, 'plantuml', 'unrestricted')).toBe(key);
    expect(policyKey(key, 'mermaid', 'restricted')).toBe(key);
    expect(policyKey(key, 'mermaid', 'unrestricted')).toBe(key);
  });

  it('gives restricted PlantUML a key of its own, which clearing covers', () => {
    const restricted = policyKey(key, 'plantuml', 'restricted');
    expect(restricted).toMatch(/^[a-f0-9]{64}$/);
    expect(restricted).not.toBe(key);
    expect(policyKeys(key)).toEqual([key, restricted]);
  });
});
