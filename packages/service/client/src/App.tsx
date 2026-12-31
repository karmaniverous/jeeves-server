import { lazy, Suspense } from 'react';
import { BrowserRouter, Route, Routes } from 'react-router-dom';

import { KeyDialogsProvider } from '@/components/KeyDialogs';
import { RunnerGate } from '@/components/runner/RunnerGate';
import { AuthStatusProvider } from '@/lib/AuthStatusProvider';
import { BrandingProvider } from '@/lib/BrandingProvider';
import { MCP_GUIDE_PATH, MCP_PAGE_PATH } from '@/lib/mcpPagePath';
import { UndoProvider } from '@/lib/UndoContext';
import { FileBrowser } from '@/pages/FileBrowser';
import { Home } from '@/pages/Home';
import { PublicContent } from '@/pages/PublicContent';
import { Runner } from '@/pages/Runner';
import { RunnerJob } from '@/pages/RunnerJob';
import { SystemStatus } from '@/pages/SystemStatus';

/**
 * The Connect page, loaded on first visit: it carries the MCP tool selection
 * (`@karmaniverous/jeeves-server-mcp`), which no other page needs.
 */
const McpPage = lazy(() =>
  import('@/pages/McpPage').then((m) => ({ default: m.McpPage })),
);

/** The Connect user guide, loaded on first visit for the same reason. */
const McpGuidePage = lazy(() =>
  import('@/pages/McpGuidePage').then((m) => ({ default: m.McpGuidePage })),
);

export default function App() {
  return (
    <BrandingProvider>
      <AuthStatusProvider>
        <KeyDialogsProvider>
          <BrowserRouter>
            <UndoProvider>
              <Routes>
                <Route
                  path="/readme"
                  element={<PublicContent key="readme" slug="readme" />}
                />
                <Route
                  path="/privacy"
                  element={<PublicContent key="privacy" slug="privacy" />}
                />
                <Route
                  path="/terms"
                  element={<PublicContent key="terms" slug="terms" />}
                />
                <Route path="/runner" element={<RunnerGate />}>
                  <Route index element={<Runner />} />
                  <Route path=":jobId" element={<RunnerJob />} />
                </Route>
                <Route path="/system" element={<SystemStatus />} />
                <Route
                  path={`/${MCP_PAGE_PATH}`}
                  element={
                    <Suspense fallback={null}>
                      <McpPage />
                    </Suspense>
                  }
                />
                <Route
                  path={`/${MCP_GUIDE_PATH}`}
                  element={
                    <Suspense fallback={null}>
                      <McpGuidePage />
                    </Suspense>
                  }
                />
                <Route path="/browse/*" element={<FileBrowser />} />
                <Route path="/" element={<Home />} />
              </Routes>
            </UndoProvider>
          </BrowserRouter>
        </KeyDialogsProvider>
      </AuthStatusProvider>
    </BrandingProvider>
  );
}
