/**
 * The red message at the bottom right of a file's page: why a block edit, an undo, a redo or a checkbox wasn't saved.
 */
export function ErrorToast({ message }: { message: string | undefined }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="fixed bottom-4 right-4 z-[200] bg-destructive text-white px-4 py-2 rounded-lg shadow-lg text-sm"
    >
      {message}
    </div>
  );
}
