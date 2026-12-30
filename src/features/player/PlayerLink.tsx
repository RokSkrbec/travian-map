// A player's name in a table: a click opens their panel and leaves the page as it is.
import { Anchor } from '@mantine/core';
import { openPlayer } from '../../app/store';
import type { Column } from '../../components/DataTable';
import { useWorld } from '../../data/worldIndex';
import { playersOf } from './data';

/** label: what to show instead of the plain name */
export function PlayerLink({ name, label }: { name: string; label?: string }) {
  const pid = playersOf(useWorld()).id.get(name), text = label ?? name;
  if (pid == null) return <>{text}</>;
  return <Anchor component="button" type="button" inherit c="inherit" className="player-link" title={`${text}: open the player's panel`} onClick={e => { e.stopPropagation(); openPlayer(pid); }}>{text}</Anchor>;
}
/** makes a column with a player's name in it open the panel */
export const linked = <R,>(c: Column<R>): Column<R> => ({ ...c, render: r => { const s = String((r as Record<string, unknown>)[c.key] ?? ''); return s && <PlayerLink name={s} />; } });
