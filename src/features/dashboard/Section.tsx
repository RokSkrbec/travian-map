// One part of the Dashboard: a title with its answer in one line, and the tool itself. The same part is shown as
// a foldable card, as a whole page, or on Home as a single line that opens the page.
import { Accordion, Group, Stack, Text, Title, UnstyledButton } from '@mantine/core';
import { IconChevronRight } from '@tabler/icons-react';
import { createContext, use, type ReactNode } from 'react';
import { PAGES, type Page as PageId } from '../../app/pages';
import { set } from '../../app/store';
import { Page } from '../../components/Page';
import { useStored } from '../../data/storage';
import { phoneView } from '../../lib/phone';

export type Look = 'card' | 'page' | 'line';
const LookContext = createContext<Look>('card');
export const SectionLook = ({ look, children }: { look: Look; children: ReactNode }) => <LookContext value={look}>{children}</LookContext>;

const PAGE: Record<string, PageId> = { away: 'away', slots: 'culture', settle: 'culture', cheap: 'culture', remind: 'reminders' };

export function Section({ id, title, line, right, children }: { id: string; title: string; line?: ReactNode; right?: ReactNode; children: ReactNode }) {
  const look = use(LookContext);
  if (look === 'page') return <Page title={title} right={right} maw={1200}><Stack gap="sm">{line && <Text>{line}</Text>}<div>{children}</div></Stack></Page>;
  if (look === 'line') {
    const to = PAGE[id];
    return (
      <UnstyledButton className="hover-row home-line" onClick={() => set({ page: to })}>
        <Text fw={600} w={210} style={{ flex: 'none' }}>{title}</Text><Text fz="sm" style={{ flex: '1 1 240px' }}>{line}</Text>
        <Group gap={4} c="dimmed" wrap="nowrap"><Text fz="xs">{PAGES[to]}</Text><IconChevronRight size={14} /></Group>
      </UnstyledButton>);
  }
  return (
    <Accordion.Item value={id}>
      {/* the actions sit beside the control, not in it: a button can't hold other buttons */}
      <Group gap={0} wrap="nowrap">
        <Accordion.Control style={{ flex: 1 }}><Title order={4}>{title}</Title>{line && <Text fz="sm" fw={400}>{line}</Text>}</Accordion.Control>
        {right && <Group gap={6} px="sm" wrap="nowrap">{right}</Group>}
      </Group>
      <Accordion.Panel>{children}</Accordion.Panel>
    </Accordion.Item>
  );
}

const SECTIONS = ['remind', 'away', 'slots', 'settle', 'cheap', 'villages', 'rest'];
/** the cards around foldable sections; which ones are folded is remembered. Only the villages without a star start folded, on a phone all but the villages */
export function Cards({ children }: { children: ReactNode }) {
  const [closed, setClosed] = useStored<string[]>('dashcards', raw => (Array.isArray(raw) ? raw : phoneView() ? SECTIONS.filter(k => k !== 'villages') : ['rest']));
  return <Accordion multiple variant="separated" value={SECTIONS.filter(k => !closed.includes(k))} onChange={v => setClosed(SECTIONS.filter(k => !v.includes(k)))}>{children}</Accordion>;
}
