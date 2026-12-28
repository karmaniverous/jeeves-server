/**
 * The site's download link, which looks like its main button: a binary file's page, the Connect page's plugins.
 */

/** Props of {@link DownloadLink}. */
interface DownloadLinkProps {
  /** The file. */
  href: string;
  /** The name to save it under; the server's own by default. */
  fileName?: string;
  /** What it downloads, where the page has several. */
  label?: string;
}

/** A link that downloads a file. */
export function DownloadLink({ href, fileName, label }: DownloadLinkProps) {
  return (
    <a
      href={href}
      download={fileName ?? true}
      aria-label={label}
      className="inline-flex items-center gap-2 px-4 py-2 bg-primary text-primary-foreground rounded-md hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
    >
      Download
    </a>
  );
}
