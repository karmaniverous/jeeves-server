/**
 * Dev server launcher — initializes jeeves-core before starting the server.
 * Use this instead of server.ts directly when running `npm run dev`.
 */
import { init } from '@karmaniverous/jeeves';

import { initConfig } from './config/index.js';

/** An environment variable's value, or the default when unset or empty. */
const envOr = (name: string, fallback: string): string => {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
};

init({
  workspacePath: envOr('JEEVES_WORKSPACE_PATH', 'J:\\jeeves'),
  configRoot: envOr('JEEVES_CONFIG_ROOT', 'J:\\config'),
});

// Pre-initialize config so server.ts finds it ready.
// In dev, default to the prod config path (port override keeps them separate).
const configPath = envOr(
  'JEEVES_SERVER_CONFIG',
  'J:\\config\\jeeves-server\\config.json',
);
const config = initConfig(configPath);

// Override port for dev to avoid colliding with the prod service.
const devPort = Number(process.env.JEEVES_SERVER_PORT) || 19340;
config.port = devPort;

await import('./server.js');
