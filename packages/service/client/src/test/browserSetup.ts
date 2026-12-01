/**
 * Setup of the client's browser tests (`vitest.config.ts`): the app's styles, so layout is real, and React's act environment. Test-only.
 */
import '@/index.css';

(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true;
