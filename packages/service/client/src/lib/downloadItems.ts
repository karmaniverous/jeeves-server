/**
 * Download menu contents for files and directories (pure): each entry names
 * the SDK binary entry that fetches it and the file name it is saved as
 * (`<base name>.<format>`, or `<directory name>.zip`/`.tar`). A diagram's
 * formats are the ones the server's link-info lists for it, so the menu
 * never offers one this host can't produce (#283).
 */

import { type AccessLevel, allowsLevel } from './accessLevel';
import { MERMAID_EXTENSIONS, PLANTUML_EXTENSIONS } from './diagramExtensions';

/** The SDK binary entry (and format) a download fetches. */
export type DownloadRequest =
  | { entry: 'raw' }
  | { entry: 'export'; format: 'pdf' | 'docx' | 'zip' | 'tar' }
  | { entry: 'exportMermaid' | 'exportPlantUml'; format: string };

/** One entry of the Download menu. */
export interface DownloadItem {
  label: string;
  request: DownloadRequest;
  filename: string;
}

/** The diagram export entry for a file type, or null for other files. */
export function diagramEntryOf(
  type: string,
): 'exportMermaid' | 'exportPlantUml' | null {
  if (type === 'mermaid' || MERMAID_EXTENSIONS.includes(type))
    return 'exportMermaid';
  if (type === 'plantuml' || PLANTUML_EXTENSIONS.includes(type))
    return 'exportPlantUml';
  return null;
}

/** Menu entries for a diagram source's export formats. */
function diagramItems(
  entry: 'exportMermaid' | 'exportPlantUml',
  baseName: string,
  formats: readonly string[],
): DownloadItem[] {
  return formats.map((format) => ({
    label: format.toUpperCase(),
    request: { entry, format },
    filename: `${baseName}.${format}`,
  }));
}

/**
 * Download menu entries. Directory archives (ZIP/Tar) are insider-only;
 * outsiders get only the formats for the file they were shared.
 *
 * @param reqPath - Browse path of the file or directory.
 * @param file - The file's name and type, or null for a directory.
 * @param isDirectory - Whether the path is a directory.
 * @param isInsider - Whether the caller is an insider.
 * @param diagramFormats - For a diagram, the formats link-info lists for
 *   it (none until they are known).
 * @returns The menu entries.
 */
export function getDownloadItems(
  reqPath: string,
  file: { fileName: string; type: string } | null,
  isDirectory: boolean | undefined,
  isInsider: boolean,
  diagramFormats: readonly string[] = [],
): DownloadItem[] {
  if (isDirectory || !file) {
    if (!isInsider) return [];
    const baseDirName = reqPath.split('/').pop() ?? 'archive';
    return [
      {
        label: 'ZIP',
        request: { entry: 'export', format: 'zip' },
        filename: `${baseDirName}.zip`,
      },
      {
        label: 'Tar',
        request: { entry: 'export', format: 'tar' },
        filename: `${baseDirName}.tar`,
      },
    ];
  }

  const baseName = file.fileName.replace(/\.[^.]+$/, '');
  const items: DownloadItem[] = [
    { label: 'Raw', request: { entry: 'raw' }, filename: file.fileName },
  ];

  if (file.type === 'markdown' || file.type === '.md') {
    items.push(
      {
        label: 'PDF',
        request: { entry: 'export', format: 'pdf' },
        filename: `${baseName}.pdf`,
      },
      {
        label: 'DOCX',
        request: { entry: 'export', format: 'docx' },
        filename: `${baseName}.docx`,
      },
    );
  }

  const diagramEntry = diagramEntryOf(file.type);
  if (diagramEntry)
    items.push(...diagramItems(diagramEntry, baseName, diagramFormats));

  return items;
}

/** Clear Cache is offered to insiders who may change the file, for files only. */
export function showClearCache(
  isDirectory: boolean | undefined,
  isInsider: boolean,
  level: AccessLevel,
): boolean {
  return isInsider && !isDirectory && allowsLevel(level, 'write');
}
