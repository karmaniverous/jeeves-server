/**
 * The Connect page's transcript settings in real Chromium (server spec 3.23, Design 5): the person's own setting shown and changed, the projects and conversations with one of their own cleared, a change that fails, someone who may not send, and settings that can't be read. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  byTestId,
  click,
  control,
  KEY,
  mountPage,
  NO_PLUGIN_DASHBOARD,
  pageAlert,
  reply,
  setUpMcpPageTests,
} from '@/test/mcpPageHarness';
import { waitFor } from '@/test/waitFor';

const server = vi.hoisted(() => ({
  mcpKey: vi.fn(),
  mcpKeyCreate: vi.fn(),
  mcpKeyRotate: vi.fn(),
  grants: vi.fn(() => Promise.resolve([])),
  grantRevoke: vi.fn(),
  authStatus: vi.fn(),
  claudeDashboard: vi.fn(),
  status: vi.fn(),
  transcriptSetting: vi.fn(),
}));
vi.mock('@/lib/server', () => ({ server, client: server }));

setUpMcpPageTests(server);

const NOTHING_SET = { sharing: 'ask', projects: [], sessions: [] };
const FOLDER = '/j/claude/ann@example.com/';
const SET = {
  sharing: 'on',
  projects: [{ id: 'proj', sharing: 'off' }],
  sessions: [
    { id: 'yes', sharing: 'on', lastActive: '2026-12-27' },
    { id: 'no', sharing: 'off', lastActive: '2026-12-01' },
  ],
};

/** Mount with these settings, and wait for the section. */
async function mountWith(
  transcriptSharing: unknown,
  folder: string | null = FOLDER,
): Promise<void> {
  server.mcpKey.mockResolvedValue(reply(KEY));
  server.claudeDashboard.mockResolvedValue({
    ...NO_PLUGIN_DASHBOARD,
    transcripts: { folder, lastAt: null, lastFailed: false },
    transcriptSharing,
  });
  await mountPage();
  await waitFor(() => {
    expect(byTestId('transcripts-last')).not.toBeNull();
  });
}

const radio = (value: string) =>
  document.body.querySelector<HTMLInputElement>(
    `input[name="transcript-sharing"][value="${value}"]`,
  );

/** The choice marked now; saved only by the button. */
const chosen = () =>
  document.body.querySelector<HTMLInputElement>(
    'input[name="transcript-sharing"]:checked',
  )?.value;

/** The choice shown as the setting. */
const current = () =>
  [...document.body.querySelectorAll('label')]
    .find((label) => label.textContent.includes('your setting now'))
    ?.querySelector('input')?.value;

const status = () =>
  document.body.querySelector<HTMLElement>('[role="status"]');

/** Mark a choice and save it. */
async function save(value: string): Promise<void> {
  await userEvent.click(radio(value)!);
  await click('Save my choice');
}

describe("the person's own setting", () => {
  it('is shown, and changed by the button alone', async () => {
    await mountWith(NOTHING_SET);
    expect([chosen(), current()]).toEqual(['ask', 'ask']);
    server.transcriptSetting.mockResolvedValue({
      ...NOTHING_SET,
      sharing: 'on',
    });
    await userEvent.click(radio('on')!);
    expect([chosen(), current()]).toEqual(['on', 'ask']);
    expect(server.transcriptSetting).not.toHaveBeenCalled();
    await click('Save my choice');
    await waitFor(() => {
      expect(current()).toBe('on');
    });
    expect(status()?.textContent).not.toBe('');
    expect(server.transcriptSetting).toHaveBeenCalledExactlyOnceWith({
      set: { level: 'person', sharing: 'on' },
    });
  });

  it('is never saved as "always" on the way to "never" with the keyboard', async () => {
    await mountWith(NOTHING_SET);
    server.transcriptSetting.mockResolvedValue({
      ...NOTHING_SET,
      sharing: 'off',
    });
    radio('ask')!.focus();
    await userEvent.keyboard('{ArrowDown}{ArrowDown}{Tab}{Enter}');
    await waitFor(() => {
      expect(current()).toBe('off');
    });
    expect(server.transcriptSetting).toHaveBeenCalledExactlyOnceWith({
      set: { level: 'person', sharing: 'off' },
    });
    expect(document.activeElement).toBe(control('Save my choice'));
  });

  it('stays, with the reason, when the change fails, and can be tried again', async () => {
    await mountWith(NOTHING_SET);
    server.transcriptSetting.mockRejectedValue(new Error('disk full'));
    await save('off');
    await waitFor(() => {
      expect(pageAlert()).toContain('disk full');
    });
    expect(current()).toBe('ask');
    expect(status()?.textContent).toBe('');
    server.transcriptSetting.mockResolvedValue({
      ...NOTHING_SET,
      sharing: 'off',
    });
    await click('Save my choice');
    await waitFor(() => {
      expect(current()).toBe('off');
    });
    expect(pageAlert()).toBeNull();
    expect(status()?.textContent).not.toBe('');
    // Marking another choice, or a failure, takes back that it was saved.
    await userEvent.click(radio('ask')!);
    expect(status()?.textContent).toBe('');
    server.transcriptSetting.mockRejectedValue(new Error('disk full'));
    await save('ask');
    await waitFor(() => {
      expect(pageAlert()).toContain('disk full');
    });
    expect(status()?.textContent).toBe('');
  });

  it("isn't offered to someone who may not send, nor what they had set", async () => {
    await mountWith({ ...SET, sharing: 'denied' });
    expect(byTestId('transcript-sharing')?.textContent).not.toBe('');
    expect(radio('on')).toBeNull();
    expect(byTestId('transcript-exceptions')).toBeNull();
  });

  it("isn't offered when it can't be read", async () => {
    await mountWith(null);
    expect(byTestId('transcript-sharing')).toBeNull();
    expect(pageAlert()).not.toBeNull();
  });
});

describe('projects and conversations with a setting of their own', () => {
  const listed = () => byTestId('transcript-exceptions')?.children;
  const links = () =>
    [
      ...document.body.querySelectorAll(
        '[data-testid="transcript-exceptions"] a',
      ),
    ].map((a) => a.getAttribute('href'));

  it.each([
    ['projects', 1, { ...SET, sessions: [] }],
    ['conversations', 2, { ...SET, projects: [] }],
  ])('are listed where there are only %s', async (_, count, settings) => {
    await mountWith(settings);
    expect(listed()).toHaveLength(count);
  });

  it('are listed, a saved conversation with its folder where that is known', async () => {
    await mountWith(SET);
    expect(
      [...(listed() ?? [])].map((li) => li.textContent.includes('not saved')),
    ).toEqual([true, false, true]);
    expect(links()).toEqual(['/browse/j/claude/ann%40example.com/yes/']);
  });

  it('have no link where the folder is unknown', async () => {
    await mountWith(SET, null);
    expect(listed()).toHaveLength(3);
    expect(links()).toEqual([]);
  });

  it('show ten conversations until asked for all', async () => {
    const sessions = Array.from({ length: 11 }, (_, n) => ({
      ...SET.sessions[0],
      id: `s${String(n)}`,
    }));
    await mountWith({ ...NOTHING_SET, sessions });
    expect(listed()).toHaveLength(10);
    await click('Show all 11 conversations');
    await waitFor(() => {
      expect(listed()).toHaveLength(11);
    });
    expect(control('Show all 11 conversations')).toBeUndefined();
    expect(document.activeElement).toBe(listed()?.[10]);
  });

  it("mark the person's setting as the answer to a change gives it", async () => {
    await mountWith(SET);
    server.transcriptSetting.mockResolvedValue(NOTHING_SET);
    await click('Clear the setting of proj');
    await waitFor(() => {
      expect(current()).toBe('ask');
    });
    expect(chosen()).toBe('ask');
  });

  it('leave a choice that is marked but not saved', async () => {
    await mountWith(SET);
    server.transcriptSetting.mockResolvedValue({ ...SET, projects: [] });
    await userEvent.click(radio('off')!);
    await click('Clear the setting of proj');
    await waitFor(() => {
      expect(listed()).toHaveLength(2);
    });
    expect([chosen(), current()]).toEqual(['off', 'on']);
  });

  it('leave the focus where the person took it meanwhile', async () => {
    await mountWith(SET);
    let answer: (after: unknown) => void = () => undefined;
    server.transcriptSetting.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    await click('Clear the setting of proj');
    radio('ask')!.focus();
    answer(NOTHING_SET);
    await waitFor(() => {
      expect(status()?.textContent).toContain('proj');
    });
    expect(document.activeElement).toBe(radio('ask'));
  });

  it('take one change at a time', async () => {
    await mountWith(SET);
    server.transcriptSetting.mockReturnValue(new Promise(() => undefined));
    await click('Clear the setting of proj');
    // Playwright waits for a button that says it is disabled.
    control('Clear the setting of no')?.click();
    control('Save my choice')?.click();
    expect(server.transcriptSetting).toHaveBeenCalledOnce();
    expect(
      control('Clear the setting of no')?.getAttribute('aria-disabled'),
    ).toBe('true');
  });

  it.each([
    ['proj', { level: 'project', id: 'proj', sharing: null }],
    ['no', { level: 'session', id: 'no', sharing: null }],
  ])('are cleared one by one, which is said (%s)', async (id, set) => {
    await mountWith(SET);
    server.transcriptSetting.mockResolvedValue({ ...NOTHING_SET });
    await click(`Clear the setting of ${id}`);
    await waitFor(() => {
      expect(byTestId('transcript-exceptions')).toBeNull();
    });
    expect(server.transcriptSetting).toHaveBeenCalledExactlyOnceWith({ set });
    await waitFor(() => {
      expect(status()?.textContent).toContain(id);
    });
    expect(document.activeElement).toBe(status());
  });
});
