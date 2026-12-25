// Pieces the sections of the Farms & changes tab share: columns, tags, the copy button and the section header.
import { Accordion, Anchor, Badge, Button, Group, Text, Title } from '@mantine/core';
import { IconCopy } from '@tabler/icons-react';
import type { ReactNode } from 'react';
import { gotoXY, markRow } from '../../app/store';
import { tableTsv, type Column } from '../../components/DataTable';
import type { WorldIndex } from '../../data/worldIndex';
import { copyText } from '../../lib/clipboard';
import { xyKey } from '../../lib/format';

// rows with coordinates open the village on the map when clicked
export interface XYRow { x?: number; y?: number; s?: number[] | null }
export const openRow = (w: WorldIndex) => (r: XYRow) => { if (r.x != null && r.y != null) gotoXY(w, r.x, r.y); };
export const markXY = (r: XYRow) => { if (r.x != null && r.y != null) markRow(r.x, r.y); };
export const xyCol = <R extends XYRow>(w: WorldIndex): Column<R> => ({
  key: 'xy', title: 'x|y', tip: 'Opens the village on travian.com in a new tab', value: r => (r.x ?? 0) * 1000 + (r.y ?? 0), text: r => (r.x == null ? '' : xyKey(r.x, r.y!)),
  render: r => (r.x == null ? '' : <Anchor href={`${w.info.url}/position_details.php?x=${r.x}&y=${r.y}`} target="_blank" rel="noopener" fz="xs" onClick={e => e.stopPropagation()}>{r.x}|{r.y} ↗</Anchor>),
});
export const distCol = <R extends { dist: number | null }>(tip?: string): Column<R> => ({
  key: 'dist', title: 'Dist.', num: true, tip, value: r => r.dist ?? 1e9, render: r => (r.dist == null ? '' : r.dist.toFixed(1)), text: r => (r.dist == null ? '' : r.dist.toFixed(1)),
});
export const Tag = ({ c, children, tip }: { c: string; children: ReactNode; tip?: string }) => <Badge size="xs" variant="light" color={c} title={tip} miw="max-content">{children}</Badge>;
export const CopyBtn = <R,>({ cols, rows }: { cols: Column<R>[]; rows: R[] }) => (
  <Button size="xs" variant="default" leftSection={<IconCopy size={14} />} disabled={!rows.length} title="Copy this list as tab-separated text (pastes into spreadsheets)"
    onClick={e => { e.stopPropagation(); copyText(tableTsv(cols, rows), `Copied ${rows.length} rows`); }}>Copy list</Button>
);
export const Head = ({ title, note, right }: { title: string; note?: string; right?: ReactNode }) => (
  // the actions sit beside the control, not in it: a button can't hold other buttons or inputs
  <Group gap={0} wrap="nowrap">
    <Accordion.Control style={{ flex: 1 }}>
      <Group gap="sm" align="baseline"><Title order={4}>{title}</Title>{note && <Text fz="xs" c="dimmed">{note}</Text>}</Group>
    </Accordion.Control>
    {right && <Group gap={6} px="sm" wrap="nowrap">{right}</Group>}
  </Group>
);
