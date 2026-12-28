/**
 * The projects and conversations with a transcript setting of their own on the Connect page, in real Chromium (server spec 3.23, Design 5): listed, linked and cleared. The server is a set of mocks.
 */
import { describe, expect, it, vi } from 'vitest';
import { userEvent } from 'vitest/browser';

import {
  byTestId,
  click,
  control,
  pageAlert,
  setUpMcpPageTests,
} from '@/test/mcpPageHarness';
import {
  chosen,
  current,
  mountWith,
  NOTHING_SET,
  radio,
  SET,
  status,
} from '@/test/sharingHarness';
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

/** Mount the page with these settings, and open the list. */
async function mountOpen(...args: Parameters<typeof mountWith>): Promise<void> {
  await mountWith(...args);
  expect(byTestId('transcript-exceptions')).toBeNull();
  await userEvent.click(
    document.body.querySelector(
      '#connect-panel-claude button[aria-expanded="false"]',
    )!,
  );
}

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
    await mountOpen(server, settings);
    expect(listed()).toHaveLength(count);
  });

  it('are listed, a saved conversation with its folder where that is known', async () => {
    await mountOpen(server, SET);
    expect(
      [...(listed() ?? [])].map((li) => li.textContent.includes('Not saved')),
    ).toEqual([true, false, true]);
    expect(links()).toEqual(['/browse/j/claude/ann%40example.com/yes/']);
  });

  it('have no link where the folder is unknown', async () => {
    await mountOpen(server, SET, null);
    expect(listed()).toHaveLength(3);
    expect(links()).toEqual([]);
  });

  it('show ten conversations until asked for all', async () => {
    const sessions = Array.from({ length: 11 }, (_, n) => ({
      ...SET.sessions[0],
      id: `s${String(n)}`,
    }));
    await mountOpen(server, { ...NOTHING_SET, sessions });
    expect(listed()).toHaveLength(10);
    await click('Show all 11 conversations');
    await waitFor(() => {
      expect(listed()).toHaveLength(11);
    });
    expect(control('Show all 11 conversations')).toBeUndefined();
    expect(document.activeElement).toBe(listed()?.[10]);
  });

  it('leave the focus on their heading when opened again', async () => {
    const sessions = Array.from({ length: 11 }, (_, n) => ({
      ...SET.sessions[0],
      id: `s${String(n)}`,
    }));
    await mountOpen(server, { ...NOTHING_SET, sessions });
    await click('Show all 11 conversations');
    const heading = '11 projects or conversations have their own setting';
    await click(heading);
    expect(listed()).toBeUndefined();
    await click(heading);
    expect(listed()).toHaveLength(10);
    expect(document.activeElement).toBe(control(heading));
  });

  it("mark the person's setting as the answer to a change gives it", async () => {
    await mountOpen(server, SET);
    server.transcriptSetting.mockResolvedValue(NOTHING_SET);
    await click('Clear the setting of proj');
    await waitFor(() => {
      expect(current()).toBe('ask');
    });
    expect(chosen()).toBe('ask');
  });

  it('stay when clearing one fails, with the reason alone', async () => {
    await mountOpen(server, SET);
    server.transcriptSetting.mockRejectedValue(new Error('disk full'));
    await click('Clear the setting of proj');
    await waitFor(() => {
      expect(pageAlert()).toContain('disk full');
    });
    expect(listed()).toHaveLength(3);
    expect(status()?.textContent).toBe('');
    expect(document.activeElement).toBe(control('Clear the setting of proj'));
  });

  it('leave a choice that is marked but not saved', async () => {
    await mountOpen(server, SET);
    server.transcriptSetting.mockResolvedValue({ ...SET, projects: [] });
    await userEvent.click(radio('off')!);
    await click('Clear the setting of proj');
    await waitFor(() => {
      expect(listed()).toHaveLength(2);
    });
    expect([chosen(), current()]).toEqual(['off', 'on']);
  });

  it('leave the focus where the person took it meanwhile', async () => {
    await mountOpen(server, SET);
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
    await mountOpen(server, SET);
    server.transcriptSetting.mockReturnValue(new Promise(() => undefined));
    await click('Clear the setting of proj');
    // Playwright waits for a button that says it is disabled.
    control('Clear the setting of no')?.click();
    await userEvent.click(radio('off')!);
    control('Save my choice')!.click();
    expect(server.transcriptSetting).toHaveBeenCalledOnce();
    expect(
      control('Clear the setting of no')?.getAttribute('aria-disabled'),
    ).toBe('true');
  });

  it.each([
    ['proj', { level: 'project', id: 'proj', sharing: null }],
    ['no', { level: 'session', id: 'no', sharing: null }],
  ])('are cleared one by one, which is said (%s)', async (id, set) => {
    await mountOpen(server, SET);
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
