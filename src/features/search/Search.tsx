// The search window, from any page with ⌘K or Ctrl+K: type, pick with the arrow keys, Enter opens.
import { Box, Button, ActionIcon, Group, Kbd, Modal, ScrollArea, Text, TextInput, UnstyledButton } from '@mantine/core';
import { useHotkeys } from '@mantine/hooks';
import { IconSearch } from '@tabler/icons-react';
import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { set, useApp } from '../../app/store';
import { useStored } from '../../data/storage';
import { useWorld } from '../../data/worldIndex';
import type { BVillage } from '../builder/plan';
import { find } from './find';

const MAC = /Mac|iPhone|iPad/.test(navigator.platform), KEYS = MAC ? '⌘ K' : 'Ctrl K';
export function SearchButton() {
  const open = () => set({ search: true });
  return <>
    <Button visibleFrom="md" size="xs" variant="default" c="dimmed" fw={400} w={210} justify="space-between" leftSection={<IconSearch size={14} />} rightSection={<Kbd size="xs">{KEYS}</Kbd>} onClick={open} aria-label="Search" styles={{ label: { flex: 1 } }}>Search</Button>
    <ActionIcon hiddenFrom="md" variant="default" size="md" aria-label="Search" onClick={open}><IconSearch size={16} /></ActionIcon>
  </>;
}
export function Search() {
  const open = useApp(s => s.search), close = () => set({ search: false });
  useHotkeys([['mod+K', () => set(s => ({ search: !s.search }))]], []);
  return (
    <Modal opened={open} onClose={close} withCloseButton={false} padding={0} size={620} yOffset={72} zIndex={300} transitionProps={{ duration: 100 }} aria-label="Search">
      <Box><SearchBox close={close} /></Box>
    </Modal>
  );
}

const loadMine = (raw: unknown): BVillage[] => (raw as { v?: BVillage[] } | null)?.v ?? [];
function SearchBox({ close }: { close: () => void }) {
  const w = useWorld(), [mine] = useStored('builder', loadMine), [text, setText] = useState(''), q = useDeferredValue(text), [at, setAt] = useState(0), list = useRef<HTMLDivElement>(null);
  const groups = useMemo(() => find(w, mine, q), [w, mine, q]), flat = groups.flatMap(g => g.hits), cur = Math.min(at, flat.length - 1);
  useEffect(() => { list.current?.querySelector('[aria-selected=true]')?.scrollIntoView({ block: 'nearest' }); }, [cur, groups]);
  const run = (i: number) => { const h = flat[i]; if (!h) return; close(); h.run(); };
  let n = 0;
  return <>
    <TextInput size="lg" variant="unstyled" px="md" data-autofocus placeholder="Player, alliance, village, region, x|y or page" leftSection={<IconSearch size={18} />} value={text} onChange={e => { setText(e.currentTarget.value); setAt(0); }}
      role="combobox" aria-label="Search" aria-expanded={flat.length > 0} aria-controls="search-list" aria-activedescendant={cur >= 0 ? `hit-${cur}` : undefined} spellCheck={false} autoComplete="off"
      onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (flat.length) setAt((cur + (e.key === 'ArrowDown' ? 1 : -1) + flat.length) % flat.length); }
        else if (e.key === 'Enter' && !e.nativeEvent.isComposing) { e.preventDefault(); if (q === text) run(cur); else { const h = find(w, mine, text).flatMap(g => g.hits)[0]; if (h) { close(); h.run(); } } }
      }} />
    <ScrollArea.Autosize mah="min(60vh, 520px)" type="auto" style={{ borderTop: '1px solid var(--mantine-color-default-border)' }}>
      <div ref={list} id="search-list" role="listbox" aria-label="Results" style={{ padding: 8 }}>
        {groups.map(g => <div key={g.name} role="group" aria-label={g.name}><Text fz="xs" c="dimmed" fw={600} px={8} pt={6} pb={2}>{g.name}</Text>
          {g.hits.map(h => { const i = n++; return (
            <UnstyledButton key={h.key} id={`hit-${i}`} role="option" aria-selected={i === cur} tabIndex={-1} className="search-hit" w="100%" px={8} py={6} onMouseMove={() => { if (i !== cur) setAt(i); }} onClick={() => run(i)}>
              <Group justify="space-between" wrap="nowrap" gap="md"><Text fz="sm" fw={500} truncate>{h.label}</Text><Text fz="xs" c="dimmed" truncate style={{ flexShrink: 2 }}>{h.note}</Text></Group>
            </UnstyledButton>); })}</div>)}
        {!flat.length && <Text fz="sm" c="dimmed" ta="center" py="md">{q.trim() ? 'Nothing found on this game world.' : 'Finds everything on this game world, and the pages of TravAtlas.'}</Text>}
      </div>
    </ScrollArea.Autosize>
  </>;
}
