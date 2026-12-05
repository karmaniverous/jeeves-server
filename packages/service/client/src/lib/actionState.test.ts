/**
 * How an action's state shows (#356): its own icon while idle, a spinner while it runs, a green tick once done, a red cross when it failed.
 */
import { Check, Download, Loader2, X } from 'lucide-react';
import { describe, expect, it } from 'vitest';

import { actionStateLook } from './actionState';

describe('actionStateLook', () => {
  it.each([
    ['idle', Download, '', ''],
    ['loading', Loader2, '', 'animate-spin'],
    ['done', Check, 'text-green-500', ''],
    ['error', X, 'text-red-500', ''],
  ] as const)('%s', (state, Icon, color, spin) => {
    expect(actionStateLook(state, Download)).toEqual({ Icon, color, spin });
  });
});
