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
});
