import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { createTtlStateMap } from './ttlStateMap.js';

describe('createTtlStateMap', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('stores and consumes an entry', () => {
    const map = createTtlStateMap<{ value: string }>(60_000);
    map.store('key1', { value: 'hello' });
    expect(map.consume('key1')).toEqual({ value: 'hello' });
  });

  it('returns null for unknown keys', () => {
    const map = createTtlStateMap<string>(60_000);
    expect(map.consume('missing')).toBeNull();
  });

  it('consumes entries only once (single-use)', () => {
    const map = createTtlStateMap<number>(60_000);
    map.store('once', 42);
    expect(map.consume('once')).toBe(42);
    expect(map.consume('once')).toBeNull();
  });

  it('overwrites existing entries for the same key', () => {
    const map = createTtlStateMap<string>(60_000);
    map.store('dup', 'first');
    map.store('dup', 'second');
    expect(map.consume('dup')).toBe('second');
  });

  it('clearAll removes all entries', () => {
    const map = createTtlStateMap<string>(60_000);
    map.store('a', 'alpha');
    map.store('b', 'beta');
    map.clearAll();
    expect(map.consume('a')).toBeNull();
    expect(map.consume('b')).toBeNull();
  });

  it('peeks without consuming', () => {
    const map = createTtlStateMap<string>(60_000);
    map.store('k', 'v');
    expect(map.peek('k')).toBe('v');
    expect(map.peek('missing')).toBeNull();
    expect(map.consume('k')).toBe('v');
    expect(map.peek('k')).toBeNull();
  });

  describe('a capped map', () => {
    it('drops the oldest entry to store a new key when full', () => {
      const map = createTtlStateMap<string>(60_000, 2);
      map.store('a', '1');
      map.store('b', '2');
      map.store('c', '3');
      expect(map.size).toBe(2);
      expect(map.peek('a')).toBeNull();
      expect(map.peek('b')).toBe('2');
      expect(map.peek('c')).toBe('3');
    });

    it('makes a key stored again the newest, dropping nothing', () => {
      const map = createTtlStateMap<string>(60_000, 2);
      map.store('a', '1');
      map.store('b', '2');
      map.store('a', '1 again');
      expect(map.size).toBe(2);
      map.store('c', '3');
      expect(map.peek('b')).toBeNull();
      expect(map.peek('a')).toBe('1 again');
    });

    it('frees a place when an entry is consumed', () => {
      const map = createTtlStateMap<string>(60_000, 2);
      map.store('a', '1');
      map.store('b', '2');
      map.consume('a');
      map.store('c', '3');
      expect(map.peek('b')).toBe('2');
      expect(map.size).toBe(2);
    });
  });

  describe('TTL behavior', () => {
    beforeEach(() => {
      vi.useFakeTimers();
    });

    it('entries survive before TTL expires', () => {
      const map = createTtlStateMap<string>(10_000);
      map.store('timed', 'value');
      vi.advanceTimersByTime(9_999);
      expect(map.consume('timed')).toBe('value');
    });

    it('entries expire after TTL', () => {
      const map = createTtlStateMap<string>(10_000);
      map.store('timed', 'value');
      vi.advanceTimersByTime(10_001);
      expect(map.consume('timed')).toBeNull();
    });

    it('a dropped entry keeps no timer that could expire its successor', () => {
      const map = createTtlStateMap<string>(10_000, 1);
      map.store('a', 'v1');
      vi.advanceTimersByTime(7_000);
      map.store('b', 'v2');
      map.store('a', 'v3');
      vi.advanceTimersByTime(7_000);
      expect(map.peek('a')).toBe('v3');
    });

    it('overwriting resets the TTL', () => {
      const map = createTtlStateMap<string>(10_000);
      map.store('reset', 'v1');
      vi.advanceTimersByTime(7_000);
      map.store('reset', 'v2');
      vi.advanceTimersByTime(7_000); // 14s total, but only 7s since overwrite
      expect(map.consume('reset')).toBe('v2');
    });
  });
});
