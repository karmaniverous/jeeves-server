import { afterEach, describe, expect, it, vi } from 'vitest';

import {
  AuthStatusContext,
  type AuthStatusState,
} from '@/lib/AuthStatusContext';
import { createElement, mountComponent, settle } from '@/test/reactHarness';

const server = vi.hoisted(() => ({ revokeSessions: vi.fn() }));
vi.mock('@/lib/server', () => ({ server, client: server }));

const { KeyDialogsProvider } = await import('./KeyDialogs');
const { KeyMenu } = await import('./KeyMenu');

afterEach(() => {
  vi.clearAllMocks();
  document.body.innerHTML = '';
});

/** Mount the key menu inside the dialogs provider, for an insider. */
async function mountMenu(isAdmin: boolean) {
  const rotateKey = vi.fn(() => Promise.resolve());
  const auth: AuthStatusState = {
    isInsider: true,
    isAdmin,
    loaded: true,
    searchEnabled: false,
    runnerLevel: null,
    rotateKey,
  };
  const page = await mountComponent(
    () =>
      createElement(
        AuthStatusContext.Provider,
        { value: auth },
        createElement(
          KeyDialogsProvider,
          null,
          createElement(KeyMenu, { variant: 'header', keyAge: '3d' }),
        ),
      ),
    {},
  );
  document.body.append(page.container);
  return { page, rotateKey };
}

/** Elements matching `selector` whose text includes `text`. */
const byText = (selector: string, text: string) =>
  Array.from(document.body.querySelectorAll<HTMLElement>(selector)).filter(
    (el) => el.textContent.includes(text),
  );

/** Open the key menu and choose an item. */
async function choose(item: string) {
  const trigger = document.body.querySelector<HTMLElement>(
    'button[title="Keys and sessions"]',
  );
  expect(trigger).not.toBeNull();
  await settle(() => {
    trigger!.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }),
    );
  });
  const [menuItem] = byText('[role="menuitem"]', item);
  expect(menuItem).toBeDefined();
  await settle(() => {
    menuItem.click();
  });
}

const dialog = () => document.body.querySelector('[role="alertdialog"]');
const button = (text: string) => byText('button', text)[0];

describe('key menu', () => {
  it(
    'rotates the share key only once confirmed',
    {
      meta: {
        harm: 'outage',
        catches:
          'One press replaces the share key without asking, and every link sent out so far stops opening.',
      },
    },
    async () => {
      const { rotateKey } = await mountMenu(false);
      await choose('Rotate share key');
      expect(dialog()?.textContent).toContain('Rotate share key?');
      expect(dialog()?.textContent).toContain(
        'sessions and MCP key are not affected',
      );
      expect(rotateKey).not.toHaveBeenCalled();
      await settle(() => {
        button('Rotate share key').click();
      });
      expect(rotateKey).toHaveBeenCalledTimes(1);
    },
  );
});
