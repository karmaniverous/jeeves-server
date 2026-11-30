import { describe, expect, it } from 'vitest';

import {
  COMPONENT_LABELS,
  type ComponentStatus,
  overallState,
  STATE_STYLES,
  SYSTEM_STATUS_REFRESH_MS,
} from './systemStatus';

const c = (state: ComponentStatus['state']): ComponentStatus => ({
  name: 'watcher',
  state,
  problems: [],
});

describe('system status display (Decision 76)', () => {
  it('is up only when every component is', () => {
    expect(overallState([])).toBe('up');
    expect(overallState([c('up'), c('up')])).toBe('up');
  });

  it('takes the worst state: down, then degraded, then unknown', () => {
    expect(overallState([c('up'), c('unknown')])).toBe('unknown');
    expect(overallState([c('unknown'), c('degraded'), c('up')])).toBe(
      'degraded',
    );
    expect(overallState([c('degraded'), c('down'), c('unknown')])).toBe('down');
    expect(overallState([c('down'), c('degraded')])).toBe('down');
  });

  it('labels every state and component, and checks every 30 s', () => {
    expect(Object.values(STATE_STYLES).map((s) => s.label)).toEqual([
      'Up',
      'Degraded',
      'Down',
      'Unknown',
    ]);
    expect(Object.keys(COMPONENT_LABELS)).toEqual([
      'server',
      'watcher',
      'qdrant',
      'runner',
      'meta',
      'openclaw',
    ]);
    expect(SYSTEM_STATUS_REFRESH_MS).toBe(30_000);
  });
});
