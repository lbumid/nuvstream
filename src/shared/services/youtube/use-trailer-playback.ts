import { useCallback, useEffect, useRef, useState } from "react";

import { invalidateTrailer, resolveTrailer } from "./resolver.service";
import type { TrailerStream } from "./types";

export type TrailerPlaybackStatus = "idle" | "resolving" | "ready" | "failed";

interface TrailerPlaybackState {
  status: TrailerPlaybackStatus;
  stream: TrailerStream | null;
}

export interface TrailerPlayback extends TrailerPlaybackState {
  /** Manual retry: re-resolves regardless of previous outcome. */
  retry: () => void;
  /** Native playback error (e.g. expired URL): re-extracts once, then fails. */
  notifyPlayerError: () => void;
}

const IDLE: TrailerPlaybackState = { status: "idle", stream: null };

/**
 * Resolves a trailer key to a playable stream with race protection:
 * only the most recent key's resolution applies to state.
 */
export function useTrailerPlayback(trailerKey: string | null): TrailerPlayback {
  const [state, setState] = useState<TrailerPlaybackState>(IDLE);
  const [attempt, setAttempt] = useState(0);
  const [prevKey, setPrevKey] = useState<string | null>(trailerKey);
  const tokenRef = useRef(0);
  const playerErrorRetriedRef = useRef(false);

  // Render-phase adjustment: key changed → back to resolving without keeping a stale stream (or idle).
  if (prevKey !== trailerKey) {
    setPrevKey(trailerKey);
    setState(
      trailerKey
        ? { status: "resolving", stream: null }
        : IDLE,
    );
  }

  useEffect(() => {
    if (!trailerKey) return;
    const token = ++tokenRef.current;
    playerErrorRetriedRef.current = false;
    let cancelled = false;

    resolveTrailer(trailerKey).then((stream) => {
      if (cancelled || token !== tokenRef.current) return;
      setState(
        stream ? { status: "ready", stream } : { status: "failed", stream: null },
      );
    });

    return () => {
      cancelled = true;
    };
  }, [trailerKey, attempt]);

  const retry = useCallback(() => {
    if (trailerKey) invalidateTrailer(trailerKey);
    playerErrorRetriedRef.current = false;
    setState((prev) => ({ status: "resolving", stream: prev.stream }));
    setAttempt((n) => n + 1);
  }, [trailerKey]);

  const notifyPlayerError = useCallback(() => {
    if (!trailerKey) return;
    invalidateTrailer(trailerKey);
    if (!playerErrorRetriedRef.current) {
      playerErrorRetriedRef.current = true;
      setState((prev) => ({ status: "resolving", stream: prev.stream }));
      setAttempt((n) => n + 1);
    } else {
      setState({ status: "failed", stream: null });
    }
  }, [trailerKey]);

  return { ...state, retry, notifyPlayerError };
}
