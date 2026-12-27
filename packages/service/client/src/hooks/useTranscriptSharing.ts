/**
 * The caller's settings for keeping their Claude transcripts (server spec 3.23, Design 5): what the dashboard said, then what the last change (`transcriptSetting`) answered. Changes go through `client`, one at a time.
 */
import type {
  SharingSettings,
  TranscriptSettingBody,
} from '@karmaniverous/jeeves-server-core';
import { useRef, useState } from 'react';

import { client } from '@/lib/server';
import { errorMessage } from '@/lib/serverErrors';

/** The settings, and changing them. */
export interface TranscriptSharing {
  /** The settings now. */
  settings: SharingSettings;
  /** Why the last change failed, if it did. */
  error: string | null;
  /** A change is running. */
  busy: boolean;
  /** Change one. The settings after it; null when it failed, or another change was running. */
  change: (
    set: TranscriptSettingBody['set'],
  ) => Promise<SharingSettings | null>;
}

/**
 * Hold the settings, and change them.
 *
 * @param loaded - The settings as the dashboard said.
 * @returns The settings and how to change them.
 */
export function useTranscriptSharing(
  loaded: SharingSettings,
): TranscriptSharing {
  const [settings, setSettings] = useState(loaded);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const running = useRef(false);

  const change = async (set: TranscriptSettingBody['set']) => {
    if (running.current) return null;
    running.current = true;
    setBusy(true);
    setError(null);
    try {
      const after = await client.transcriptSetting({ set });
      setSettings(after);
      return after;
    } catch (e) {
      setError(errorMessage(e, 'Could not change the setting.'));
      return null;
    } finally {
      running.current = false;
      setBusy(false);
    }
  };

  return { settings, error, busy, change };
}
