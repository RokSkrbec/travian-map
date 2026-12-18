// Coordinates in two fields, x and y. Pasting "12|-39" (or "(12|−39)") into either fills both; Enter submits.
import { Group, TextInput, type MantineSize } from '@mantine/core';
import { useEffect, useState } from 'react';
import { cleanGameText } from '../lib/format';
import { parseXY, type XY } from '../lib/xy';

interface Props {
  value: XY | null;
  onChange: (xy: XY | null) => void;
  onEnter?: (xy: XY | null) => void;
  size?: MantineSize;
  label?: string;
}

const num = (s: string) => { const t = cleanGameText(s).trim(); return /^-?\d+$/.test(t) ? +t : null; };

export function XYInput({ value, onChange, onEnter, size = 'xs', label }: Props) {
  const [x, setX] = useState(value ? String(value.x) : ''), [y, setY] = useState(value ? String(value.y) : '');
  // follow outside changes (e.g. filled from a pasted farm list)
  useEffect(() => {
    const cur = num(x) != null && num(y) != null ? { x: num(x)!, y: num(y)! } : null;
    if (value?.x !== cur?.x || value?.y !== cur?.y) { setX(value ? String(value.x) : ''); setY(value ? String(value.y) : ''); }
  }, [value?.x, value?.y]); // eslint-disable-line react-hooks/exhaustive-deps

  const change = (nx: string, ny: string, typed: string) => {
    const p = parseXY(typed);
    if (p) { nx = String(p.x); ny = String(p.y); }
    setX(nx); setY(ny);
    const X = num(nx), Y = num(ny);
    onChange(X != null && Y != null ? { x: X, y: Y } : null);
  };
  const key = (e: React.KeyboardEvent) => {
    if (e.key !== 'Enter' || !onEnter) return;
    e.preventDefault();
    const X = num(x), Y = num(y);
    onEnter(X != null && Y != null ? { x: X, y: Y } : null);
  };
  const field = { size, w: 64, inputMode: 'numeric' as const, onKeyDown: key, styles: { section: { fontSize: 11 } } };
  return (
    <Group gap={4} wrap="nowrap" title="Type coordinates, or paste x|y into either field">
      {label && <span style={{ fontSize: 'var(--mantine-font-size-xs)' }}>{label}</span>}
      <TextInput {...field} placeholder="x" leftSection="x" leftSectionWidth={18} value={x} onChange={e => change(e.currentTarget.value, y, e.currentTarget.value)} />
      <TextInput {...field} placeholder="y" leftSection="y" leftSectionWidth={18} value={y} onChange={e => change(x, e.currentTarget.value, e.currentTarget.value)} />
    </Group>
  );
}
