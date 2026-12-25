/**
 * The Connect page's **The instance** section (spec 3.20 Design 6): this server's name, version, health and uptime, from the public `status` reply, and where its full health is.
 */
import { Link } from 'react-router-dom';

import { useLoaded } from '@/hooks/useLoaded';
import { MCP_SECTIONS } from '@/lib/mcpSections';
import { client } from '@/lib/server';
import { uptimeText } from '@/lib/uptime';

/** The status call (stable, for the hook). */
const loadStatus = () => client.status();

export function InstanceSection() {
  const { value: status, loadError } = useLoaded(
    loadStatus,
    "Could not load this instance's status.",
  );
  return (
    <section id={MCP_SECTIONS.instance.slug}>
      <h2>{MCP_SECTIONS.instance.text}</h2>
      {loadError && <p data-testid="instance-load-error">{loadError}</p>}
      {status && (
        <p data-testid="instance-status">
          {status.name} {status.version}: <strong>{status.status}</strong>, up{' '}
          {uptimeText(status.uptime)}.
        </p>
      )}
      <p>
        Insiders with no scopes see every part&apos;s health on{' '}
        <Link to="/system">System status</Link>.
      </p>
    </section>
  );
}
