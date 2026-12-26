// A sortable, dense table for big lists: click a header to sort, rows can be clicked, long lists show the
// first rows with a "Show all" button. Columns know how to sort, show and copy their value.
import { Box, Button, Table, Text, Tooltip, UnstyledButton } from '@mantine/core';
import { IconChevronDown, IconChevronUp } from '@tabler/icons-react';
import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { fmt } from '../lib/format';
import { toTsv } from '../lib/clipboard';

export interface Column<R> {
  key: string;
  title: ReactNode;
  tip?: string;
  num?: boolean;                          // right-aligned, sorts high → low first
  value?: (r: R) => string | number;      // what it sorts by (default: r[key])
  render?: (r: R) => ReactNode;           // what it shows (default: the value)
  text?: (r: R) => string;                // what "Copy" puts in (default: the value)
  cut?: boolean;                          // long text is cut with … (full text on hover)
  descFirst?: boolean;                    // first click sorts high → low
  w?: number | string;
}
export interface Sort { key: string; dir: 1 | -1 }

interface Props<R> {
  rows: R[];
  cols: Column<R>[];
  sort: Sort;
  onSort: (s: Sort) => void;
  rowKey: (r: R, i: number) => string;
  onRowClick?: (r: R) => void;
  rowStyle?: (r: R) => React.CSSProperties | undefined;
  active?: (r: R) => boolean;            // e.g. the last clicked village
  /** any click in a row, links included (e.g. to remember the last clicked village) */
  onRowMark?: (r: R) => void;
  /** what opens under a row (nothing for a closed row) */
  detail?: (r: R) => ReactNode;
  limit?: number;
  empty?: ReactNode;
  maxHeight?: number | string;     // the table scrolls inside this height, with its header kept on top
}

const valueOf = <R,>(c: Column<R>, r: R) => (c.value ? c.value(r) : (r as Record<string, unknown>)[c.key] as string | number);
export function sortRows<R>(rows: R[], cols: Column<R>[], s: Sort) {
  const c = cols.find(x => x.key === s.key) ?? cols[0];
  return [...rows].sort((a, b) => {
    const x = valueOf(c, a), y = valueOf(c, b);
    return (typeof x === 'number' && typeof y === 'number' ? x - y : String(x ?? '').localeCompare(String(y ?? ''))) * s.dir;
  });
}
export const tableTsv = <R,>(cols: Column<R>[], rows: R[]) =>
  toTsv(cols.map(c => (typeof c.title === 'string' ? c.title : c.key)), rows.map(r => cols.map(c => (c.text ? c.text(r) : valueOf(c, r) ?? '') as string)));
export const nextSort = <R,>(cols: Column<R>[], s: Sort, key: string): Sort => {
  const c = cols.find(x => x.key === key);
  return s.key === key ? { key, dir: s.dir === 1 ? -1 : 1 } : { key, dir: c?.num || c?.descFirst ? -1 : 1 };
};

export function DataTable<R>({ rows, cols, sort, onSort, rowKey, onRowClick, rowStyle, active, onRowMark, detail, limit = 200, empty, maxHeight = '70vh' }: Props<R>) {
  const [all, setAll] = useState(false);
  const sorted = useMemo(() => sortRows(rows, cols, sort), [rows, cols, sort]);
  const shown = all ? sorted : sorted.slice(0, limit);
  if (!rows.length && empty) return <Text c="dimmed" fz="sm" py="sm">{empty}</Text>;
  const table = (
    <Table striped highlightOnHover={!!onRowClick} stickyHeader tabularNums fz="xs" verticalSpacing={4} horizontalSpacing={8} style={{ whiteSpace: 'nowrap' }}>
      <Table.Thead>
        <Table.Tr>
          {cols.map(c => (
            <Table.Th key={c.key} w={c.w} ta={c.num ? 'right' : undefined} p={0}>
              <Tooltip label={c.tip} disabled={!c.tip} multiline maw={320} withinPortal openDelay={300}>
                <UnstyledButton onClick={() => onSort(nextSort(cols, sort, c.key))} px={8} py={5} w="100%" fz="xs" fw={600}
                  style={{ display: 'flex', alignItems: 'center', gap: 2, justifyContent: c.num ? 'flex-end' : 'flex-start' }}>
                  {c.title}
                  {sort.key === c.key && (sort.dir > 0 ? <IconChevronUp size={12} /> : <IconChevronDown size={12} />)}
                </UnstyledButton>
              </Tooltip>
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {shown.map((r, i) => { const more = detail?.(r); return (
          <Fragment key={rowKey(r, i)}><Table.Tr onClick={onRowClick ? () => onRowClick(r) : undefined}
            onClickCapture={onRowMark ? () => onRowMark(r) : undefined}
            style={{ cursor: onRowClick ? 'pointer' : undefined, ...rowStyle?.(r) }}
            className={active?.(r) ? 'last-row' : undefined}>
            {cols.map(c => {
              const v = valueOf(c, r);
              return (
                <Table.Td key={c.key} ta={c.num ? 'right' : undefined} title={c.cut && typeof v === 'string' ? v : undefined}
                  style={c.cut ? { maxWidth: 180, overflow: 'hidden', textOverflow: 'ellipsis' } : undefined}>
                  {c.render ? c.render(r) : typeof v === 'number' && c.num ? fmt(v) : v}
                </Table.Td>
              );
            })}
          </Table.Tr>
          {more && <Table.Tr><Table.Td colSpan={cols.length} style={{ whiteSpace: 'normal' }}>{more}</Table.Td></Table.Tr>}</Fragment>
        ); })}
      </Table.Tbody>
    </Table>
  );
  return (
    <>
      <Box style={{ overflow: 'auto', maxHeight }}>{table}</Box>
      {!all && rows.length > limit && <Button variant="subtle" size="xs" mt={6} onClick={() => setAll(true)}>Show all {fmt(rows.length)}</Button>}
    </>
  );
}
