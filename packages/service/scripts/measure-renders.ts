/**
 * Measures what local diagram renders cost on the machine it runs on (row T27c, item 4): wall time per render and peak memory of each batch, for Mermaid (mermaid-cli with the server's Chrome options) and PlantUML (the jar, `-pipe`), one at a time and 4 and 8 at once, so `diagrams.render.maxConcurrent`'s default can be chosen from data. Spawns Chrome and Java; writes only to a temp folder it removes.
 *
 * Run from `packages/service`:
 *
 * ```
 * npx tsx scripts/measure-renders.ts [--chrome <path>] [--jar <path>] [--java <path>] [--runs <n>] [--levels 1,4,8]
 * ```
 *
 * Chrome defaults to `PUPPETEER_EXECUTABLE_PATH`, then puppeteer's own;
 * the jar to `vendor/plantuml.jar`; Java to `java`. Peak memory is the
 * rise in the machine's used memory (total minus free) over the batch,
 * sampled every 25 ms, so close other work first; on Linux the peak RSS
 * of the renders' process trees is reported too.
 *
 * @packageDocumentation
 */

import { execFile } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const here = path.dirname(fileURLToPath(import.meta.url));

const { values } = parseArgs({
  options: {
    chrome: { type: 'string' },
    jar: {
      type: 'string',
      default: path.join(here, '..', 'vendor', 'plantuml.jar'),
    },
    java: { type: 'string', default: 'java' },
    runs: { type: 'string', default: '3' },
    levels: { type: 'string', default: '1,4,8' },
  },
});

/** A Mermaid flowchart and sequence diagram of ordinary size. */
const MERMAID = `flowchart LR
  A[Client] -->|POST /mcp| B{authenticate}
  B -->|MCP key| C[MCP handler]
  B -->|anything else| D[401]
  C --> E[app.inject]
  E --> F[access hook]
  F --> G[catalog route]
  G --> H[(files)]
  subgraph Server
    B
    C
    E
    F
    G
  end
`;

/** A PlantUML sequence diagram of ordinary size. */
const PLANTUML = `@startuml
actor User
participant "Web UI" as UI
participant "jeeves-server" as S
database Files
User -> UI : open folder
UI -> S : GET /api/path/j/docs
S -> Files : readdir
Files --> S : entries
S --> UI : 200 listing
User -> UI : delete file
UI -> S : POST /api/delete/j/docs/a.md { dryRun }
S --> UI : preview
UI -> S : POST /api/delete/j/docs/a.md { userConfirmed }
S -> Files : unlink
S --> UI : 200 deleted
@enduml
`;

/** Peak memory over a batch: the system-wide rise and (Linux) process RSS. */
function startSampling(): () => { systemMiB: number; treeMiB?: number } {
  const used = () => os.totalmem() - os.freemem();
  const base = used();
  let peak = base;
  let treePeak = 0;
  const linux = process.platform === 'linux';
  const timer = setInterval(() => {
    peak = Math.max(peak, used());
    if (linux) treePeak = Math.max(treePeak, descendantRss(process.pid));
  }, 25);
  return () => {
    clearInterval(timer);
    return {
      systemMiB: (peak - base) / 2 ** 20,
      ...(linux ? { treeMiB: treePeak / 2 ** 20 } : {}),
    };
  };
}

/** Linux: total RSS (bytes) of every process below `pid`, from /proc. */
function descendantRss(pid: number): number {
  const parents = new Map<number, number[]>();
  const rss = new Map<number, number>();
  for (const entry of fs.readdirSync('/proc')) {
    if (!/^\d+$/.test(entry)) continue;
    try {
      const status = fs.readFileSync(`/proc/${entry}/status`, 'utf8');
      const ppid = Number(/^PPid:\s+(\d+)/m.exec(status)?.[1]);
      const kb = Number(/^VmRSS:\s+(\d+)/m.exec(status)?.[1] ?? 0);
      rss.set(Number(entry), kb * 1024);
      parents.set(ppid, [...(parents.get(ppid) ?? []), Number(entry)]);
    } catch {
      // The process ended while being read.
    }
  }
  let total = 0;
  const stack = [...(parents.get(pid) ?? [])];
  while (stack.length > 0) {
    const child = stack.pop() as number;
    total += rss.get(child) ?? 0;
    stack.push(...(parents.get(child) ?? []));
  }
  return total;
}

/** One Mermaid render to PNG, as `services/mermaid.ts` runs it. */
async function renderMermaid(dir: string, i: number): Promise<void> {
  const { run } = await import('@mermaid-js/mermaid-cli');
  const input = path.join(dir, `m${String(i)}.mmd`);
  fs.writeFileSync(input, MERMAID);
  await run(input, path.join(dir, `m${String(i)}.png`) as `${string}.png`, {
    quiet: true,
    outputFormat: 'png',
    puppeteerConfig: {
      ...(values.chrome || process.env.PUPPETEER_EXECUTABLE_PATH
        ? {
            executablePath:
              values.chrome ?? process.env.PUPPETEER_EXECUTABLE_PATH,
          }
        : {}),
      headless: 'shell',
      args: ['--no-sandbox', '--disable-setuid-sandbox'],
    },
    parseMMDOptions: {
      backgroundColor: 'white',
      viewport: { width: 1600, height: 1200, deviceScaleFactor: 2 },
      mermaidConfig: { securityLevel: 'strict' },
    },
  });
}

/** One PlantUML render to PNG on the jar (`-pipe`). */
function renderPlantUml(): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = execFile(
      values.java,
      ['-Djava.awt.headless=true', '-jar', values.jar, '-pipe', '-tpng'],
      { encoding: 'buffer', maxBuffer: 64 * 2 ** 20, windowsHide: true },
      (err) => {
        if (err) reject(new Error(err.message, { cause: err }));
        else resolve();
      },
    );
    child.stdin?.end(PLANTUML);
  });
}

/** Run `level` renders at once; per-render wall times and the batch's peak. */
async function batch(level: number, render: (i: number) => Promise<void>) {
  const stop = startSampling();
  const started = performance.now();
  const times = await Promise.all(
    Array.from({ length: level }, async (_, i) => {
      const t = performance.now();
      await render(i);
      return performance.now() - t;
    }),
  );
  return { wallMs: performance.now() - started, times, ...stop() };
}

/** Format a number with no decimals. */
const n = (value: number) => value.toFixed(0);

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'measure-renders-'));
const levels = values.levels.split(',').map(Number);
const runs = Number(values.runs);
console.log(
  `host ${os.hostname()} · ${os.platform()} ${os.arch()} · ${String(os.cpus().length)} CPUs · ${n(os.totalmem() / 2 ** 30)} GiB · Node ${process.version}`,
);
console.log(
  'engine | at once | run | batch wall ms | per-render ms (min/median/max) | peak system MiB | peak process-tree MiB',
);
try {
  for (const [engine, render] of [
    ['mermaid', (i: number) => renderMermaid(dir, i)],
    ['plantuml', () => renderPlantUml()],
  ] as const) {
    await render(0); // Warm-up (module load, JIT, disk cache), not reported.
    for (const level of levels)
      for (let run = 1; run <= runs; run++) {
        const r = await batch(level, render);
        const sorted = [...r.times].sort((a, b) => a - b);
        console.log(
          [
            engine,
            level,
            run,
            n(r.wallMs),
            `${n(sorted[0])}/${n(sorted[Math.floor(sorted.length / 2)])}/${n(sorted[sorted.length - 1])}`,
            n(r.systemMiB),
            r.treeMiB === undefined ? '-' : n(r.treeMiB),
          ].join(' | '),
        );
      }
  }
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
