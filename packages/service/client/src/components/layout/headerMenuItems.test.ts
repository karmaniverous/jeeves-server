import { describe, expect, it, vi } from 'vitest';

import { headerMenuItems } from './headerMenuItems';

const base = { theme: 'dark' as const, onToggleTheme: vi.fn() };

describe('headerMenuItems', () => {
  it('lists every control in header order with its breakpoint for an insider', () => {
    const menu = vi.fn();
    const items = headerMenuItems({
      ...base,
      isInsider: true,
      keyMenu: true,
      downloadMenuItem: menu,
      linkMenuItem: menu,
    });
    expect(items.map((i) => i.breakpoint)).toEqual([
      'bp-400',
      'bp-480',
      'sm',
      'md',
      'md',
      'md',
      'md',
    ]);
    expect(items.slice(0, 2).map((i) => [i.node, i.hasNestedDropdown])).toEqual(
      [
        [menu, true],
        [menu, true],
      ],
    );
    // The key submenu is a nested dropdown too (Decision 36).
    const dismiss = vi.fn();
    const keyMenu = items[2].node as (d: () => void) => { props: unknown };
    expect(keyMenu(dismiss).props).toEqual({
      variant: 'menuItem',
      keyAge: undefined,
      onSelect: dismiss,
    });
    expect(items[2].hasNestedDropdown).toBe(true);
  });

  it('adds System status after Runner for an admin only (Decision 76)', () => {
    const labels = (isAdmin?: boolean) =>
      headerMenuItems({ ...base, isInsider: true, isAdmin })
        .map((i) => JSON.stringify(i.node))
        .filter((s) => s.includes('/runner') || s.includes('/system'))
        .map((s) => (s.includes('/system') ? 'system' : 'runner'));
    expect(labels(true)).toEqual(['runner', 'system']);
    expect(labels(false)).toEqual(['runner']);
    expect(labels()).toEqual(['runner']);
  });

  it('adds the Connect page after Runner for an insider session only (Decision 35)', () => {
    const links = (hasSession?: boolean) =>
      headerMenuItems({ ...base, isInsider: true, hasSession })
        .map((i) => JSON.stringify(i.node))
        .filter((s) => s.includes('/runner') || s.includes('/connect'))
        .map((s) => (s.includes('/connect') ? 'connect' : 'runner'));
    expect(links(true)).toEqual(['runner', 'connect']);
    expect(links(false)).toEqual(['runner']);
    expect(links()).toEqual(['runner']);
  });

  it('calls that page Connect (Decision 212)', () => {
    const labels = headerMenuItems({
      ...base,
      isInsider: true,
      hasSession: true,
    }).map((i) => JSON.stringify(i.node));
    expect(labels.find((s) => s.includes('/connect'))).toContain('"Connect"');
  });

  it('leaves out link, download, key and runner items when absent or not an insider', () => {
    expect(
      headerMenuItems({ ...base, isInsider: false }).map((i) => i.breakpoint),
    ).toEqual(['md', 'md', 'md']);
  });
});
