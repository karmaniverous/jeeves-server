/**
 * PublicContent page — renders public markdown (privacy, terms, readme)
 * without requiring authentication, in the shared document frame.
 */
import { DocumentPage } from '@/components/layout/DocumentPage';
import { usePublicContent } from '@/hooks/usePublicContent';
import { useDocumentTitle } from '@/lib/documentTitle';

interface PublicContentProps {
  slug: string;
}

/** Map slug to a display title for breadcrumbs. */
const TITLES: Record<string, string> = {
  readme: 'User Guide',
  privacy: 'Privacy Policy',
  terms: 'Terms of Service',
};

export function PublicContent({ slug }: PublicContentProps) {
  useDocumentTitle(null);
  const { file, loading, error } = usePublicContent(slug);

  return (
    <DocumentPage
      breadcrumbs={[{ label: TITLES[slug] ?? slug, path: slug }]}
      file={file}
      reqPath={slug}
      loading={loading}
      error={error}
    />
  );
}
