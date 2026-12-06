/**
 * New file and New folder in real Chromium (Decision 39; next-file-operations.md, Web UI): each creates in the folder shown, refuses a name the server would refuse before sending it, shows the server's message when the name is taken and offers a free name, which editing the name drops; below 400px wide the two buttons become one three-dots menu. The server is a set of mocks.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';
import { page, userEvent } from 'vitest/browser';

import {
  alertText,
  control,
  mountControls,
  nameInput,
  reported,
  serverError,
  unmountControls,
} from '@/test/operationsHarness';

const server = vi.hoisted(() => ({
  fileCreate: vi.fn(),
  directoryCreate: vi.fn(),
  linkInfo: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

afterEach(() => {
  unmountControls();
  vi.clearAllMocks();
});

/** Click a control once it is shown. */
async function click(label: string) {
  await vi.waitFor(() => {
    expect(control(label)).toBeDefined();
  });
  await userEvent.click(control(label) as HTMLElement);
}

describe('New file and New folder', () => {
  it('collapses into a three-dots menu on a very narrow screen', async () => {
    const shown = (label: string) =>
      (control(label)?.getBoundingClientRect().width ?? 0) > 0;
    await mountControls('toolbar', 'r');
    expect([shown('New file'), shown('New folder'), shown('New')]).toEqual([
      true,
      true,
      false,
    ]);
    await page.viewport(360, 800);
    try {
      expect([shown('New file'), shown('New folder'), shown('New')]).toEqual([
        false,
        false,
        true,
      ]);
      server.fileCreate.mockResolvedValue({ created: '/r/a.md' });
      await click('New');
      const item = () =>
        [
          ...document.body.querySelectorAll<HTMLElement>('[role="menuitem"]'),
        ].find((el) => el.textContent.trim() === 'New file');
      await vi.waitFor(() => {
        expect(item()).toBeDefined();
      });
      await userEvent.click(item() as HTMLElement);
      await userEvent.type(nameInput() as HTMLInputElement, 'a.md');
      await click('Create');
      await vi.waitFor(() => {
        expect(reported.created).toEqual(['r/a.md']);
      });
    } finally {
      await page.viewport(414, 896);
    }
  });

  it('creates a folder in the folder shown', async () => {
    server.directoryCreate.mockResolvedValue({ created: '/r/new' });
    await mountControls('toolbar', 'r');
    await click('New folder');
    await userEvent.type(nameInput() as HTMLInputElement, 'new');
    await click('Create');
    await vi.waitFor(() => {
      expect(reported.created).toEqual(['r/new']);
    });
    expect(server.directoryCreate).toHaveBeenCalledWith({ '*': 'r/new' });
  });

  it.each([
    ['sub/x.md', 'contains a path separator'],
    ['CONIN$', 'is a reserved device name'],
    ['notes.', 'ends with a dot or a space'],
  ])(
    'refuses %j by the server’s rule before sending it (#351 finding 13)',
    async (name, problem) => {
      await mountControls('toolbar', 'r');
      await click('New file');
      await userEvent.type(nameInput() as HTMLInputElement, name);
      await click('Create');
      await vi.waitFor(() => {
        expect(alertText()).toBe(`Name ${JSON.stringify(name)} ${problem}`);
      });
      expect(server.fileCreate).not.toHaveBeenCalled();
      expect(reported.created).toEqual([]);
    },
  );

  it('shows the server’s message when the name is taken', async () => {
    server.fileCreate.mockRejectedValue(
      serverError(409, 'SERVER_CONFLICT', '/r/a.md already exists'),
    );
    await mountControls('toolbar', 'r');
    await click('New file');
    await userEvent.type(nameInput() as HTMLInputElement, 'a.md');
    await click('Create');
    await vi.waitFor(() => {
      expect(alertText()).toBe('/r/a.md already exists');
    });
    expect(reported.created).toEqual([]);
  });

  it('drops the free name once the name is edited', async () => {
    server.fileCreate.mockRejectedValue(
      serverError(409, 'SERVER_CONFLICT', '/r/a.md already exists'),
    );
    server.linkInfo.mockResolvedValue({ exists: false });
    await mountControls('toolbar', 'r');
    await click('New file');
    await userEvent.type(nameInput() as HTMLInputElement, 'a.md');
    await click('Create');
    await vi.waitFor(() => {
      expect(control('Use “a (copy).md”')).toBeDefined();
    });
    await userEvent.type(nameInput() as HTMLInputElement, 'x');
    expect(control('Use “a (copy).md”')).toBeUndefined();
  });

  it('offers a free name after a 409', async () => {
    server.fileCreate.mockRejectedValue(
      serverError(409, 'SERVER_CONFLICT', '/r/a.md already exists'),
    );
    server.linkInfo.mockImplementation((input: { '*': string }) =>
      Promise.resolve({ exists: input['*'] === 'r/a (copy).md' }),
    );
    await mountControls('toolbar', 'r');
    await click('New file');
    await userEvent.type(nameInput() as HTMLInputElement, 'a.md');
    await click('Create');
    await click('Use “a (2).md”');
    expect(nameInput()?.value).toBe('a (2).md');
  });
});
