import type { ServerEntryName } from '@karmaniverous/jeeves-server-core';

import type { AccessClass } from '../api/routeAccess.js';
import type { Identity } from '../auth/credentials.js';
import type { AuthQuery } from '../auth/resolve.js';
import type { ScopeList } from '../auth/scopeAccess.js';
import type { HeldPass } from '../auth/transcriptPass.js';
import type { AccessMode } from '../config/types.js';

declare module 'fastify' {
  interface FastifyRequest {
    /**
     * What the access hook resolved for a catalog route: the entry, its
     * access class, the caller's identity and, on the key-exchange and
     * webhook entries, the signing key's name (a machine key name, or
     * an insider's email for an event link).
     */
    access?: {
      entry: ServerEntryName;
      class: AccessClass;
      identity?: Identity;
      keyName?: string;
    };
    /**
     * The query string as sent, kept by the access hook before validation
     * replaces `request.query` with the entry's (credential-free) query:
     * the credentials and share parameters a handler re-checks.
     */
    credentialQuery?: AuthQuery & { path?: string };
    accessMode?: AccessMode;
    authSeed?: string;
    /**
     * The scope objects the caller's paths must all pass:
     * the identity's, or a share credential's signer's; empty when
     * unrestricted; absent on public entries without an identity.
     */
    scopes?: ScopeList;
    insiderEmail?: string;
    keyAge?: string | null;
    deepShareParams?: { d: string; dirs: string; s: string };
    authMatchedPath?: string | null;
    /**
     * At `/event`, the insider whose MCP key `X-Jeeves-Event-Key` carried
     * (Decision 174): their event reaches only insider routes.
     */
    eventInsider?: string;
    /**
     * At `/event`, the pass `X-Jeeves-Transcript-Pass` carried: the event may
     * only be its session's transcript.
     */
    transcriptPass?: HeldPass;
  }
}
