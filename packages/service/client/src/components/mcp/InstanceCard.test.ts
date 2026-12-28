/**
 * The Connect page's **This instance** card: the pill's colour follows the server's health, and only an insider with no scopes gets the link to System status, which is for them alone.
 */
import { beforeEach, expect, it, vi } from 'vitest';

import { AuthStatusContext } from '@/lib/AuthStatusContext';
import {
  createElement,
  MemoryRouter,
  mountComponent,
  settle,
} from '@/test/reactHarness';

const client = vi.hoisted(() => ({ status: vi.fn() }));
vi.mock('@/lib/server', () => ({ client }));

const { InstanceCard } = await import('./InstanceCard');

/** The card for a reader with or without scopes. */
function Card({ isAdmin }: { isAdmin: boolean }) {
  return createElement(
    MemoryRouter,
    null,
    createElement(
      AuthStatusContext.Provider,
      {
        value: {
          isInsider: true,
          isAdmin,
          loaded: true,
          searchEnabled: false,
          rotateKey: () => Promise.resolve(),
        },
      },
      createElement(InstanceCard),
    ),
  );
}

const reply = (status: string) => ({
  name: 'jeeves-server',
  version: '3.23.0',
  uptime: 60,
  status,
});

beforeEach(() => {
  client.status.mockReset();
});

it.each([
  ['healthy', 'Up', 'text-green-800'],
  ['degraded', 'Degraded', 'text-amber-800'],
  ['unhealthy', 'Down', 'text-red-800'],
])('says %s as System status does', async (status, label, colour) => {
  client.status.mockResolvedValue(reply(status));
  const card = await mountComponent(Card, { isAdmin: false });
  await settle();
  const pill = [...card.container.querySelectorAll('span')].find(
    (span) => span.className.includes(colour) && span.textContent === label,
  );
  expect(pill).toBeDefined();
  await card.unmount();
});

it.each([true, false])('links System status: %s', async (isAdmin) => {
  client.status.mockResolvedValue(reply('healthy'));
  const card = await mountComponent(Card, { isAdmin });
  await settle();
  expect(card.container.querySelector('a[href="/system"]') !== null).toBe(
    isAdmin,
  );
  await card.unmount();
});
