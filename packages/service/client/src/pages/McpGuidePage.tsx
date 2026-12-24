/**
 * The Connect user guide's page (next-mcp.md, MCP page; #356): the guide as a document, in the frame of the other document pages (contents sidebar, reading card), under the Connect page in the breadcrumbs, with this server's URL and the caller's masked key filled in.
 */
import { DocumentPage } from '@/components/layout/DocumentPage';
import { useMcpGuide } from '@/hooks/useMcpGuide';
import { useDocumentTitle } from '@/lib/documentTitle';
import { MCP_GUIDE_PATH, MCP_PAGE_PATH } from '@/lib/mcpPagePath';

const breadcrumbs = [
  { label: 'Connect', path: MCP_PAGE_PATH },
  { label: 'User guide', path: MCP_GUIDE_PATH },
];

export function McpGuidePage() {
  useDocumentTitle('Connect user guide');
  const { file, loading, error } = useMcpGuide();

  return (
    <DocumentPage
      breadcrumbs={breadcrumbs}
      file={file}
      reqPath={MCP_GUIDE_PATH}
      loading={loading}
      error={error}
    />
  );
}
