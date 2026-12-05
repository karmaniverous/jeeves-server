import { lazy, Suspense } from 'react';
import { BrowserRouter, Routes, Route } from 'react-router-dom';

import { BrandingProvider } from '@/lib/BrandingProvider';
import { KeyDialogsProvider } from '@/components/KeyDialogs';
import { AuthStatusProvider } from '@/lib/AuthStatusProvider';
import { UndoProvider } from '@/lib/UndoContext';
import { FileBrowser } from '@/pages/FileBrowser';
import { Home } from '@/pages/Home';
import { Runner } from '@/pages/Runner';
import { SystemStatus } from '@/pages/SystemStatus';
import { RunnerJob } from '@/pages/RunnerJob';
import { MCP_GUIDE_PATH, MCP_PAGE_PATH } from '@/lib/mcpPagePath';
import { PublicContent } from '@/pages/PublicContent';

/**
 * The MCP page, loaded on first visit: it carries the MCP tool selection
 * (`@karmaniverous/jeeves-server-mcp`), which no other page needs.
 */
const McpPage = lazy(() =>
  import('@/pages/McpPage').then((m) => ({ default: m.McpPage })),
);

/** The MCP user guide, loaded on first visit for the same reason. */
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
                <Route path="/runner/:jobId" element={<RunnerJob />} />
                <Route path="/runner" element={<Runner />} />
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
