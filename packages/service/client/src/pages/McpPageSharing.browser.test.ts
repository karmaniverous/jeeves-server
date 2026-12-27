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

/** Mount with these settings, and wait for the section. */
async function mountWith(transcriptSharing: unknown): Promise<void> {
  server.mcpKey.mockResolvedValue(reply(KEY));
  server.claudeDashboard.mockResolvedValue({
    ...NO_PLUGIN_DASHBOARD,
    transcripts: { folder: FOLDER, lastAt: null, lastFailed: false },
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

/** The choice shown as set. */
const chosen = () =>
  document.body.querySelector<HTMLInputElement>(
    'input[name="transcript-sharing"]:checked',
  )?.value;

describe("the person's own setting", () => {
  it('is shown, and changed by a click', async () => {
    await mountWith(NOTHING_SET);
    expect(chosen()).toBe('ask');
    server.transcriptSetting.mockResolvedValue({
      ...NOTHING_SET,
      sharing: 'on',
    });
    await userEvent.click(radio('on')!);
    await waitFor(() => {
      expect(chosen()).toBe('on');
    });
    expect(server.transcriptSetting).toHaveBeenCalledExactlyOnceWith({
      set: { level: 'person', sharing: 'on' },
    });
  });

  it('stays, with the reason, when the change fails', async () => {
    await mountWith(NOTHING_SET);
    server.transcriptSetting.mockRejectedValue(new Error('disk full'));
    await userEvent.click(radio('off')!);
    await waitFor(() => {
      expect(pageAlert()).toContain('disk full');
    });
    expect(chosen()).toBe('ask');
    expect(radio('off')?.disabled).toBe(false);
    server.transcriptSetting.mockResolvedValue({
      ...NOTHING_SET,
      sharing: 'off',
    });
    await userEvent.click(radio('off')!);
    await waitFor(() => {
      expect(chosen()).toBe('off');
    });
    expect(pageAlert()).toBeNull();
  });

  it("isn't offered to someone who may not send", async () => {
    await mountWith({ ...NOTHING_SET, sharing: 'denied' });
    expect(byTestId('transcript-sharing')).not.toBeNull();
    expect(radio('on')).toBeNull();
  });

  it("isn't offered when it can't be read", async () => {
    await mountWith(null);
    expect(byTestId('transcript-sharing')).toBeNull();
    expect(pageAlert()).not.toBeNull();
  });
});

describe('projects and conversations with a setting of their own', () => {
  const SET = {
    sharing: 'on',
    projects: [{ id: 'proj', sharing: 'off' }],
    sessions: [
      { id: 'yes', sharing: 'on', lastActive: '2026-12-27' },
      { id: 'no', sharing: 'off', lastActive: '2026-12-01' },
    ],
  };

  it.each([
    ['projects', 1, { ...SET, sessions: [] }],
    ['conversations', 2, { ...SET, projects: [] }],
  ])('are listed where there are only %s', async (_, count, settings) => {
    await mountWith(settings);
    expect(byTestId('transcript-exceptions')?.children).toHaveLength(count);
  });

  it("can't be changed, nor the person's own, while a change runs", async () => {
    await mountWith(SET);
    server.transcriptSetting.mockReturnValue(new Promise(() => undefined));
    await click('Clear the setting of proj');
    await waitFor(() => {
      expect(radio('off')?.disabled).toBe(true);
    });
    const clear = byTestId('transcript-exceptions')?.querySelectorAll('button');
    expect([...(clear ?? [])].map((b) => b.disabled)).toEqual([
      true,
      true,
      true,
    ]);
  });

  it('are listed, a saved conversation with its folder', async () => {
    await mountWith(SET);
    const list = byTestId('transcript-exceptions');
    expect(
      [...(list?.children ?? [])].map((li) =>
        li.textContent.includes('not saved'),
      ),
    ).toEqual([true, false, true]);
    expect(
      [...(list?.querySelectorAll('a') ?? [])].map((a) =>
        a.getAttribute('href'),
      ),
    ).toEqual(['/browse/j/claude/ann%40example.com/yes/']);
  });

  it.each([
    ['proj', { level: 'project', id: 'proj', sharing: null }],
    ['no', { level: 'session', id: 'no', sharing: null }],
  ])('are cleared one by one (%s)', async (id, set) => {
    await mountWith(SET);
    server.transcriptSetting.mockResolvedValue({ ...NOTHING_SET });
    await click(`Clear the setting of ${id}`);
    await waitFor(() => {
      expect(byTestId('transcript-exceptions')).toBeNull();
    });
    expect(server.transcriptSetting).toHaveBeenCalledExactlyOnceWith({ set });
    expect(control(`Clear the setting of ${id}`)).toBeUndefined();
  });
});
