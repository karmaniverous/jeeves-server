/**
 * The site's shared controls (#356): tabs mark and report the selected tab and stay on one line when asked; the copy button copies its text and shows the outcome; the status pill colours system states as it does job statuses and can say a label; the action dialog shows the error as an alert with its hint, submits as a form, and can lock Cancel.
 */
import { afterEach, describe, expect, it, vi } from 'vitest';

import { createElement, mountComponent, settle } from '@/test/reactHarness';

import { ActionDialog } from './ActionDialog';
import { CopyButton } from './CopyButton';
import { StatusPill } from './runner/StatusPill';
import { Tabs } from './Tabs';

let unmount: () => Promise<void> = () => Promise.resolve();

afterEach(async () => {
  await unmount();
  vi.restoreAllMocks();
  document.body.innerHTML = '';
});

/** Mount an element in the document. */
async function show(element: ReturnType<typeof createElement>) {
  const mounted = await mountComponent(() => element, {});
  document.body.append(mounted.container);
  unmount = mounted.unmount;
  return mounted.container;
}

describe('Tabs', () => {
  const tabs = [
    { id: 'curl', label: 'curl' },
    { id: 'cursor', label: 'Cursor' },
  ] as const;

  it('marks the selected tab, names each for its panel and reports a click', async () => {
    const onSelect = vi.fn();
    const container = await show(
      createElement(Tabs, {
        tabs,
        selected: 'curl',
        onSelect,
        label: 'AI clients',
        idPrefix: 'mcp-tab',
        panelId: 'panel',
      }),
    );
    const list = container.querySelector('[role="tablist"]');
    expect(list?.getAttribute('aria-label')).toBe('AI clients');
    const [curl, cursor] = [
      ...container.querySelectorAll<HTMLElement>('[role="tab"]'),
    ];
    expect([curl.id, cursor.id]).toEqual(['mcp-tab-curl', 'mcp-tab-cursor']);
    expect(curl.getAttribute('aria-selected')).toBe('true');
    expect(cursor.getAttribute('aria-selected')).toBe('false');
    expect(curl.className).toContain('border-blue-500');
    expect(cursor.className).not.toContain('border-blue-500');
    expect(cursor.getAttribute('aria-controls')).toBe('panel');
    await settle(() => {
      cursor.click();
    });
    expect(onSelect).toHaveBeenCalledWith('cursor');
  });
});

describe('Tabs on one line', () => {
  it.each([
    [true, 'flex-nowrap', 'flex-wrap'],
    [false, 'flex-wrap', 'flex-nowrap'],
  ])('nowrap %s: the row is %s only', async (nowrap, has, hasNot) => {
    const container = await show(
      createElement(Tabs, {
        tabs: [{ id: 'raw', label: 'Raw' }],
        selected: 'raw',
        onSelect: () => undefined,
        label: 'View',
        nowrap,
      }),
    );
    const classes = (
      container.querySelector('[role="tablist"]') as HTMLElement
    ).className.split(' ');
    expect(classes).toContain(has);
    expect(classes).not.toContain(hasNot);
  });
});

describe('CopyButton', () => {
  /** Stub the clipboard; returns its `writeText`. */
  const clipboard = (writeText: () => Promise<void>) => {
    const spy = vi.fn(writeText);
    vi.stubGlobal('navigator', { clipboard: { writeText: spy } });
    return spy;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it.each([
    ['copied', () => Promise.resolve(), 'Copied', 'text-green-500'],
    [
      'refused',
      () => Promise.reject(new Error('denied')),
      'Copy failed',
      'text-red-500',
    ],
  ])(
    'copies its text and shows the outcome: %s',
    async (_name, write, said, colour) => {
      const writeText = clipboard(write);
      const container = await show(
        createElement(CopyButton, { text: 'secret', label: 'Copy MCP key' }),
      );
      const button = container.querySelector('button') as HTMLElement;
      expect(button.getAttribute('aria-label')).toBe('Copy MCP key');
      expect(button.textContent).toBe('');
      await settle(() => {
        button.click();
      });
      expect(writeText).toHaveBeenCalledWith('secret');
      expect(button.textContent).toBe(said);
      expect(button.className).toContain(colour);
    },
  );
});

describe('StatusPill', () => {
  it.each([
    ['up', 'ok'],
    ['down', 'error'],
  ])('colours the system state %s as the job status %s', async (state, job) => {
    const container = await show(
      createElement(
        'div',
        null,
        createElement(StatusPill, { status: state, label: 'Label' }),
        createElement(StatusPill, { status: job }),
      ),
    );
    const [system, runner] = [...container.querySelectorAll('span')];
    expect(system.textContent).toBe('Label');
    expect(runner.textContent).toBe(job);
    expect(system.className).toBe(runner.className);
  });

  it('gives degraded its own colour', async () => {
    const container = await show(
      createElement(StatusPill, { status: 'degraded' }),
    );
    expect(container.querySelector('span')?.className).toContain('amber');
  });
});

describe('ActionDialog', () => {
  /** The open dialog. */
  const dialog = () =>
    document.body.querySelector('[role="alertdialog"]') as HTMLElement;

  it('shows the error as an alert with its hint, and submits as a form', async () => {
    const onSubmit = vi.fn();
    await show(
      createElement(
        ActionDialog,
        {
          open: true,
          onOpenChange: () => undefined,
          title: 'New file',
          error: 'Name taken',
          hint: createElement('p', { 'data-testid': 'hint' }, 'Use another'),
          actions: createElement('button', { type: 'submit' }, 'Create'),
          onSubmit,
        },
        createElement('input', { 'aria-label': 'Name' }),
      ),
    );
    expect(dialog().querySelector('h2')?.textContent).toBe('New file');
    expect(dialog().querySelector('[role="alert"]')?.textContent).toBe(
      'Name taken',
    );
    const form = dialog().querySelector('form') as HTMLFormElement;
    expect(
      [...form.querySelectorAll('input, [role="alert"], [data-testid], button')]
        .map((el) => el.textContent || el.getAttribute('aria-label'))
        .slice(0, 3),
    ).toEqual(['Name', 'Name taken', 'Use another']);
    await settle(() => {
      form.requestSubmit();
    });
    expect(onSubmit).toHaveBeenCalledTimes(1);
  });

  it('shows no alert without an error, and can lock Cancel', async () => {
    await show(
      createElement(ActionDialog, {
        open: true,
        onOpenChange: () => undefined,
        title: 'Rotate?',
        cancelLabel: 'Close',
        cancelDisabled: true,
        actions: null,
      }),
    );
    expect(dialog().querySelector('[role="alert"]')).toBeNull();
    expect(dialog().querySelector('form')).toBeNull();
    const cancel = dialog().querySelector('button') as HTMLButtonElement;
    expect(cancel.textContent).toBe('Close');
    expect(cancel.disabled).toBe(true);
  });
});
