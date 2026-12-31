/**
 * FileBrowser — thin composition root that wires hooks and components together.
 */
import { useNavigate } from 'react-router-dom';

import { DirectoryListingView } from '@/components/DirectoryListingView';
import { DownloadDropdown } from '@/components/DownloadDropdown';
import { DriveList } from '@/components/DriveList';
import { EntryActions } from '@/components/EntryActions';
import { ErrorToast } from '@/components/ErrorToast';
import { FileContentView } from '@/components/FileContentView';
import { Header } from '@/components/layout/Header';
import { LinkDropdown } from '@/components/LinkDropdown';
import { Loading } from '@/components/Loading';
import { TabBar } from '@/components/TabBar';
import { UndoRedoControls } from '@/components/UndoRedoControls';
import { useErrorToast } from '@/hooks/useErrorToast';
import { useFileBrowser } from '@/hooks/useFileBrowser';
import { useUndoRedo } from '@/hooks/useUndoRedo';
import { mayWriteFile } from '@/lib/accessLevel';
import { useAuthStatus } from '@/lib/AuthStatusContext';
import { browseRoute } from '@/lib/pageAuth';
import { pathAfter } from '@/lib/pathOperations';
import { linkMenuFlags } from '@/lib/shareLinks';

/** A menu item's `onStateChange`: dismiss the menu shortly after `done`. */
const dismissWhenDone = (onDismiss: () => void) => (s: string) => {
  if (s === 'done') setTimeout(onDismiss, 800);
};

export function FileBrowser() {
  const {
    reqPath,
    theme,
    toggleTheme,
    shareSettings,
    setShareSettings,
    mobileTocOpen,
    setMobileTocOpen,
    proseWidth,
    toggleProseWidth,
    drives,
    directory,
    directoryPath,
    fileRaw,
    fileRendered,
    file,
    loading,
    error,
    editing,
    setEditing,
    viewTab,
    setViewTab,
    breadcrumbs,
    isInsider,
    searchEnabled,
    keyAge,
    topBarRef,
    mainRef,
    topBarHeight,
    handleSave,
    refetch,
    ticks,
  } = useFileBrowser();
  const { isAdmin } = useAuthStatus();
  const navigate = useNavigate();

  // Undo and redo, for the header's buttons and the page's shortcuts
  const { error: toast, showError } = useErrorToast();
  const { onUndo, onRedo, saving, canUndo, canRedo } = useUndoRedo(
    reqPath,
    refetch,
    showError,
  );

  const mayEdit = !!file && mayWriteFile(file);
  const showFileView = !!file || (loading && !!reqPath);

  // What the download control exports (none while editing).
  const download = editing
    ? undefined
    : file
      ? { file, level: file.level }
      : directory
        ? { file: null, isDirectory: true, level: directory.level }
        : undefined;
  // The link control's props (insiders only, none while editing).
  const link =
    !editing && isInsider
      ? {
          path: `/${reqPath}`,
          shareSettings,
          onShareSettingsChange: setShareSettings,
          ...linkMenuFlags(isAdmin, !!file),
        }
      : undefined;

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Fixed top bar */}
      <div ref={topBarRef} className="fixed top-0 left-0 right-0 z-50">
        <Header
          breadcrumbs={breadcrumbs}
          isInsider={isInsider}
          searchEnabled={searchEnabled}
          theme={theme}
          onToggleTheme={toggleTheme}

          keyAge={editing ? undefined : keyAge}
          showKeyMenu={!editing}
          downloadDropdown={
            download && (
              <DownloadDropdown
                reqPath={reqPath}
                {...download}
                variant="header"
              />
            )
          }
          downloadMenuItem={
            download &&
            ((onDismiss) => (
              <DownloadDropdown
                reqPath={reqPath}
                {...download}
                variant="menuItem"
                onStateChange={dismissWhenDone(onDismiss)}
              />
            ))
          }
          linkControls={link && <LinkDropdown {...link} variant="header" />}
          linkMenuItem={
            link &&
            ((onDismiss) => (
              <LinkDropdown
                {...link}
                variant="menuItem"
                onStateChange={dismissWhenDone(onDismiss)}
              />
            ))
          }
        />

        {/* Tabs for file views */}
        {showFileView && (
          <TabBar
            reqPath={reqPath}
            file={file}
            fileRendered={fileRendered}
            viewTab={viewTab}
            setViewTab={setViewTab}
            proseWidth={proseWidth}
            toggleProseWidth={toggleProseWidth}
            mayEdit={mayEdit}
            editing={editing}
            setEditing={setEditing}
            mobileTocOpen={mobileTocOpen}
            setMobileTocOpen={setMobileTocOpen}
            loading={loading}
            entryActions={
              !editing && isInsider && file ? (
                <EntryActions
                  path={reqPath}
                  variant="buttons"
                  level={file.level}
                  onDone={({ operation, source, target }) => {
                    const next = pathAfter(operation, source, target);
                    if (next !== null) void navigate(browseRoute(next, ''));
                  }}
                />
              ) : undefined
            }
            undoRedoControls={
              !editing && mayEdit && (canUndo || canRedo) ? (
                <UndoRedoControls
                  canUndo={canUndo}
                  canRedo={canRedo}
                  saving={saving}
                  onUndo={onUndo}
                  onRedo={onRedo}
                />
              ) : undefined
            }
          />
        )}
      </div>

      <main
        ref={mainRef}
        className={
          showFileView
            ? 'px-0 pb-32 overflow-y-auto'
            : 'p-4 pb-32 md:px-6 md:pt-6 overflow-y-auto'
        }
        style={{
          marginTop: `${String(topBarHeight)}px`,
          height: `calc(100vh - ${String(topBarHeight)}px)`,
        }}
      >
        {loading && !reqPath && <Loading />}
        {error && (
          <div className="text-destructive text-sm">Error: {error}</div>
        )}

        {/* Drive listing */}
        {!loading && !error && drives && (
          <DriveList
            drives={drives}
            isInsider={isInsider}
            shareSettings={shareSettings}
            onShareSettingsChange={setShareSettings}
          />
        )}

        {/* Directory listing */}
        {!loading && !error && directory && (
          <DirectoryListingView
            reqPath={reqPath}
            initial={directory}
            initialPath={directoryPath}
            isInsider={isInsider}
            shareSettings={shareSettings}
            onShareSettingsChange={setShareSettings}
            scrollRef={mainRef}
          />
        )}

        {/* File viewer */}
        {!error && showFileView && (
          <FileContentView
            reqPath={reqPath}
            file={file}
            fileRaw={fileRaw}
            fileRendered={fileRendered}
            viewTab={viewTab}
            editing={editing}
            setEditing={setEditing}
            proseWidth={proseWidth}
            topBarHeight={topBarHeight}
            mainRef={mainRef}
            mobileTocOpen={mobileTocOpen}
            setMobileTocOpen={setMobileTocOpen}
            onSave={handleSave}
            edits={{ onUndo, onRedo, onError: showError, refetch, ticks }}
            loading={loading}
          />
        )}
      </main>

      <ErrorToast message={toast} />
    </div>
  );
}
