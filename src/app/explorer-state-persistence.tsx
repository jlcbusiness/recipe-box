'use client';

import { startTransition, useEffect, useRef, useState } from 'react';
import type { ExplorerState, ExplorerStateContext } from '../lib/explorer-state';
import { saveExplorerState } from './actions/explorer-state';

export function ExplorerStatePersistence({
  context,
  state,
  persistOnMount = false,
}: {
  context: ExplorerStateContext;
  state: ExplorerState;
  persistOnMount?: boolean;
}) {
  const fingerprint = JSON.stringify({ context, state });
  const previousFingerprint = useRef(persistOnMount ? null : fingerprint);
  const latestFingerprint = useRef(fingerprint);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (previousFingerprint.current === fingerprint) return;

    previousFingerprint.current = fingerprint;
    latestFingerprint.current = fingerprint;
    const stateToSave = persistOnMount ? { ...state } : { ...state, schema_version: 1 as const };
    if (!persistOnMount) delete stateToSave.display_preferences;
    startTransition(() => {
      void saveExplorerState(context, stateToSave)
        .then((result) => {
          if (latestFingerprint.current === fingerprint) {
            setError(result.error ?? null);
          }
        })
        .catch(() => {
          if (latestFingerprint.current === fingerprint) {
            setError('Explorer state could not be saved.');
          }
        });
    });
  }, [context, fingerprint, persistOnMount, state]);

  return error ? (
    <p className="recipe-status-message" role="alert">
      {error}
    </p>
  ) : null;
}
