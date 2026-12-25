/**
 * The Connect page's notice to an insider with no scopes (3.22 Design 8, Decision 215): each setting the server's config file still holds that no longer does anything, why, and that it can be deleted. The server names them to such an insider only.
 */
import type { ClaudeDashboard } from '@/lib/claudeDashboard';

interface DeprecatedSettingsProps {
  /** The settings; undefined when there are none or the reader isn't told. */
  settings: ClaudeDashboard['deprecatedSettings'];
}

export function DeprecatedSettings({ settings }: DeprecatedSettingsProps) {
  if (!settings?.length) return null;
  return (
    <aside
      aria-label="Settings no longer used"
      data-testid="deprecated-settings"
      className="not-prose my-4 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm"
    >
      <p>
        This server&apos;s config file still holds settings that no longer do
        anything. You can delete them:
      </p>
      <ul className="mt-2 list-disc pl-5">
        {settings.map(({ key, reason }) => (
          <li key={key}>
            <code>{key}</code>: {reason}
          </li>
        ))}
      </ul>
    </aside>
  );
}
