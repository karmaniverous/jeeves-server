import { Readable, Writable } from 'node:stream';

import { describe, expect, it } from 'vitest';

import { readAll, runStdio } from './stdio.js';

/** A stream that collects what is written. */
const collector = (): { stream: Writable; text: () => string } => {
  const chunks: string[] = [];
  return {
    stream: new Writable({
      write(chunk: Buffer, _encoding, done) {
        chunks.push(chunk.toString());
        done();
      },
    }),
    text: () => chunks.join(''),
  };
};

describe('readAll', () => {
  it('joins buffers and strings as UTF-8', async () => {
    expect(
      await readAll(Readable.from([Buffer.from('caf'), 'é', Buffer.from('!')])),
    ).toBe('café!');
  });
});

describe('runStdio', () => {
  it("writes the hook's output as JSON", async () => {
    const out = collector();
    await runStdio(Readable.from(['{"a":1}']), out.stream, (input) =>
      Promise.resolve({ systemMessage: input }),
    );
    expect(JSON.parse(out.text())).toEqual({ systemMessage: '{"a":1}' });
  });

  it('writes nothing for no output', async () => {
    const out = collector();
    await runStdio(Readable.from(['x']), out.stream, () =>
      Promise.resolve(null),
    );
    expect(out.text()).toBe('');
  });

  it('does nothing when stdin fails', async () => {
    const out = collector();
    const stdin = new Readable({
      read() {
        this.destroy(new Error('stdin closed'));
      },
    });
    let ran = false;
    await runStdio(stdin, out.stream, () => {
      ran = true;
      return Promise.resolve(null);
    });
    expect(ran).toBe(false);
    expect(out.text()).toBe('');
  });

  it('does nothing when the hook throws', async () => {
    const out = collector();
    await runStdio(Readable.from(['x']), out.stream, () =>
      Promise.reject(new Error('boom')),
    );
    expect(out.text()).toBe('');
  });

  it('ignores a stdout that fails', async () => {
    const stdout = new Writable({
      write(_chunk, _encoding, done) {
        done(Object.assign(new Error('EPIPE'), { code: 'EPIPE' }));
      },
    });
    await runStdio(Readable.from(['x']), stdout, () =>
      Promise.resolve({ systemMessage: 'hi' }),
    );
    await new Promise((resolve) => setImmediate(resolve));
    expect(stdout.listenerCount('error')).toBe(1);
  });
});
