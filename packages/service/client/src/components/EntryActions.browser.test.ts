import { afterEach, describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  consequences,
  control,
  mountControls,
  nameInput,
  preview,
  reported,
  unmountControls,
} from '@/test/operationsHarness';
import { waitFor } from '@/test/waitFor';

const server = vi.hoisted(() => ({
  pathDelete: vi.fn(),
  pathCopy: vi.fn(),
  pathMove: vi.fn(),
  pathRename: vi.fn(),
  fileCreate: vi.fn(),
  directoryCreate: vi.fn(),
  linkInfo: vi.fn(),
  drives: vi.fn(),
  browse: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

afterEach(() => {
  unmountControls();
  vi.clearAllMocks();
});

/** Click a control once it is shown. */
async function click(label: string) {
  await waitFor(() => {
    expect(control(label)).toBeDefined();
  });
  await userEvent.click(control(label)!);
}

/** Replace the name in the dialog. */
async function typeName(name: string) {
  const input = nameInput()!;
  await userEvent.clear(input);
  await userEvent.type(input, name);
}

describe('Delete from a listing row', () => {
  it(
    'deletes nothing when cancelled',
    {
      meta: { harm: 'data-loss', catches: 'Pressing Cancel deletes the file.' },
    },
    async () => {
      server.pathDelete.mockResolvedValue(preview(['/r/a.md']));
      await mountControls('menu', 'r/a.md');
      await click('Actions for a.md');
      await click('Delete');
      await waitFor(() => {
        expect(consequences()).not.toEqual([]);
      });
      await click('Cancel');
      expect(server.pathDelete).toHaveBeenCalledTimes(1);
      expect(reported.done).toEqual([]);
    },
  );
});

describe('Rename on the file page', () => {
  it(
    'never confirms a target whose review answered after the name changed',
    {
      meta: {
        harm: 'data-loss',
        catches:
          'A rename goes to another name than the one the person was shown.',
      },
    },
    async () => {
      let answer: (value: unknown) => void = () => undefined;
      server.pathRename.mockImplementation(
        (input: { name: string; dryRun?: boolean }) =>
          input.dryRun && input.name === 'b.md'
            ? new Promise((resolve) => {
                answer = resolve;
              })
            : Promise.resolve(
                input.dryRun
                  ? preview(['/r/a.md', `/r/${input.name}`])
                  : { renamed: 1, from: '/r/a.md', to: `/r/${input.name}` },
              ),
      );
      await mountControls('buttons', 'r/a.md');
      await click('Rename');
      await typeName('b.md');
      await click('Review');
      await typeName('c.md');
      answer(preview(['/r/a.md', '/r/b.md']));
      await new Promise((resolve) => setTimeout(resolve, 50));
      expect(consequences()).toEqual([]);
      await click('Review');
      await waitFor(() => {
        expect(consequences()[0]).toBe('/r/a.md → /r/c.md: 4 items (5 B).');
      });
      await click('Rename');
      await waitFor(() => {
        expect(server.pathRename).toHaveBeenLastCalledWith({
          '*': 'r/a.md',
          name: 'c.md',
          userConfirmed: true,
        });
      });
    },
  );
});
