/**
 * Whether the caller's Claude conversations are saved here (server spec 3.23, Designs 5 and 14), in the Connect page's **Saving your conversations** card: their own setting (always, ask, never), changed only by its button, since arrow keys pass through every choice; the projects and sessions set otherwise (`SharingExceptions`); and how else it changes. A button stays enabled while a change runs, so that it keeps the focus. Where they may not send transcripts, it says so instead.
 */
import type { SharingSettings as Settings } from '@karmaniverous/jeeves-server-core';
import { useRef, useState } from 'react';

import { CardPart, Expander } from '@/components/mcp/DashboardCard';
import { SharingExceptions } from '@/components/mcp/SharingExceptions';
import { Button } from '@/components/ui/button';
import { useTranscriptSharing } from '@/hooks/useTranscriptSharing';

/** The person's choices. */
const CHOICES = [
  { value: 'ask', text: 'Ask me in each new conversation or project' },
  { value: 'on', text: 'Always save them' },
  { value: 'off', text: 'Never save them' },
] as const;

interface SharingSettingsProps {
  /** The settings as the dashboard said. */
  loaded: Settings;
  /** The caller's transcript folder, if known. */
  folder: string | null;
}

export function SharingSettings({ loaded, folder }: SharingSettingsProps) {
  const { settings, error, busy, change } = useTranscriptSharing(loaded);
  const { sharing, projects, sessions } = settings;
  const [choice, setChoice] = useState(sharing);
  const [message, setMessage] = useState('');
  /** How often a choice was marked. */
  const marked = useRef(0);
  const status = useRef<HTMLParagraphElement>(null);

  if (sharing === 'denied')
    return (
      <CardPart>
        <p data-testid="transcript-sharing">
          Your conversations aren&apos;t saved here: this instance files no
          transcripts, or its operator doesn&apos;t let you send them.
        </p>
      </CardPart>
    );

  const save = async () => {
    if (choice === 'denied') return;
    setMessage('');
    const before = marked.current;
    const now = await change({ level: 'person', sharing: choice });
    // Not beside another choice, marked meanwhile.
    if (now && marked.current === before) setMessage('Saved.');
  };
  /** Its button goes with it, so the focus moves to what says it is done. */
  const clear = async (level: 'project' | 'session', id: string) => {
    const from = document.activeElement;
    setMessage('');
    const now = await change({ level, id, sharing: null });
    if (!now) return;
    // A choice marked but not saved stays marked.
    setChoice((current) => (current === sharing ? now.sharing : current));
    setMessage(`Cleared the setting of ${id}.`);
    const { activeElement, body } = document;
    if (activeElement === from || activeElement === body)
      status.current?.focus();
  };

  return (
    <>
      <div data-testid="transcript-sharing">
        <CardPart>
          <form
            className="space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void save();
            }}
          >
            <fieldset className="space-y-1">
              <legend className="mb-1">
                Save your Claude conversations to this instance?
              </legend>
              {CHOICES.map(({ value, text }) => (
                <label key={value} className="flex items-center gap-1.5">
                  <input
                    type="radio"
                    name="transcript-sharing"
                    value={value}
                    checked={choice === value}
                    onChange={() => {
                      marked.current += 1;
                      setChoice(value);
                      setMessage('');
                    }}
                  />
                  {text}
                  {sharing === value && ' (your setting now)'}
                </label>
              ))}
            </fieldset>
            <p className="text-muted-foreground">
              When Claude asks, nothing is saved until you answer.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Button
                type="submit"
                size="sm"
                className="aria-disabled:opacity-50"
                aria-disabled={busy}
              >
                Save my choice
              </Button>
              <p role="status" ref={status} tabIndex={-1}>
                {message}
              </p>
            </div>
          </form>
          {error && (
            <p role="alert" className="text-red-500">
              {error}
            </p>
          )}
        </CardPart>
      </div>
      <CardPart>
        <SharingExceptions
          projects={projects}
          sessions={sessions}
          folder={folder}
          busy={busy}
          onClear={(level, id) => void clear(level, id)}
        />
        <Expander label="Changing it from Claude, and older plugins">
          <p className="text-muted-foreground">
            Tell Claude &ldquo;don&apos;t save this conversation&rdquo; or
            &ldquo;always save my conversations&rdquo;. A plugin that still
            sends with an MCP key doesn&apos;t ask: it saves unless you choose
            never or turn a conversation off, and a project&apos;s setting
            doesn&apos;t stop it. To be asked, install the plugin again from
            this page, without a key.
          </p>
        </Expander>
      </CardPart>
    </>
  );
}
