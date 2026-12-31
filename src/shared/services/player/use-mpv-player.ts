import engine, { type MpvPlayer } from '@engine';
import { useEffect, useMemo, useRef } from 'react';

/**
 * An MPV player for `source`, or null while there is none. A new source reuses the player.
 * `takeStart` gives the second to start each video from.
 */
export function useMpvPlayer(
  source: { url: string; headers: Record<string, string>; slot: string } | null,
  takeStart: () => number,
): MpvPlayer | null {
  const active = source !== null;
  // MpvPlayer is only an ambient type declaration in @engine; the runtime class lives on the default native module.
  // eslint-disable-next-line import/no-named-as-default-member
  const player = useMemo(() => (active ? new engine.MpvPlayer() : null), [active]);
  useEffect(() => () => player?.release(), [player]);

  const latest = useRef({ source, takeStart });
  latest.current = { source, takeStart };
  const key = source && JSON.stringify(source);
  useEffect(() => {
    const { source: next, takeStart: start } = latest.current;
    if (!player || !next) return;
    player.load({ url: next.url, headers: next.headers, start: start() });
    player.play();
  }, [player, key]);
  return player;
}
