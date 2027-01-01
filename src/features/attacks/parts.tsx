// Small pieces the views of the attack planner share.
import { Badge, Group, Text } from '@mantine/core';
import { useEffect, useState, type ReactNode } from 'react';
import type { Kind } from './model';

export type AnyKind = Kind | 'support';
export const COLOR = { real: 'red', fake: 'blue', support: 'green' } as const;
export const useNow = (ms = 1000) => {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), ms); return () => clearInterval(t); }, [ms]);
  return now;
};
export const KindBadge = ({ k, n, onClick, title }: { k: AnyKind; n?: number; onClick?: () => void; title?: string }) => (onClick
  ? <Badge component="button" type="button" size="sm" variant="light" tt="none" color={COLOR[k]} title={title} style={{ cursor: 'pointer', border: 0 }} onClick={onClick}>{k}</Badge>
  : <Badge size="sm" variant="light" tt="none" color={COLOR[k]} title={title} style={{ flex: 'none', minWidth: 'max-content' }}>{n != null && `${n} `}{k}</Badge>);
export const Lid = ({ id, kind }: { id: string; kind?: AnyKind }) => <Badge size="xs" radius="sm" variant={kind ? 'filled' : 'outline'} color={kind ? COLOR[kind] : 'gray'}>{id}</Badge>;
export const Two = ({ a, b }: { a: ReactNode; b: ReactNode }) => <><div>{a}</div><Text component="div" fz="xs" c="dimmed">{b}</Text></>;
/** how many real and fake, as badges */
export function KindCounts({ real, fake, D, right }: { real: number; fake: number; D: boolean; right?: boolean }) {
  return <Group gap={4} justify={right ? 'flex-end' : undefined}>{real > 0 && <KindBadge k={D ? 'support' : 'real'} n={real} />}{fake > 0 && <KindBadge k="fake" n={fake} />}</Group>;
}
