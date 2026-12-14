import { describe, expect, it } from 'vitest';

import { GenerateError } from './errors.js';
import { pluginNameFromHost } from './names.js';

describe('pluginNameFromHost', () => {
  it.each([
    ['jeeves.johngalt.id', 'jeeves-johngalt-id'],
    ['dev.jeeves.johngalt.id', 'jeeves-dev-jeeves-johngalt-id'],
    ['lima.example.com', 'jeeves-lima-example-com'],
    ['Lima.Example.COM', 'jeeves-lima-example-com'],
    ['jeevesbox.example.com', 'jeeves-jeevesbox-example-com'],
    ['xn--bcher-kva.example', 'jeeves-xn-bcher-kva-example'],
  ])('%s gives %s', (host, name) => {
    expect(pluginNameFromHost(host)).toBe(name);
  });

  it.each(['jeeves', 'jeeves.skills', '--'])(
    'refuses %s, which gives no instance plugin name',
    (host) => {
      expect(() => pluginNameFromHost(host)).toThrow(GenerateError);
    },
  );
});
