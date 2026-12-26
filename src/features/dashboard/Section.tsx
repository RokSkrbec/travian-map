// One foldable section of the Dashboard: the title and its one-line answer stay visible when it is folded.
import { Accordion, Group, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';

export const Section = ({ id, title, line, right, children }: { id: string; title: string; line?: ReactNode; right?: ReactNode; children: ReactNode }) => (
  <Accordion.Item value={id}>
    {/* the actions sit beside the control, not in it: a button can't hold other buttons */}
    <Group gap={0} wrap="nowrap">
      <Accordion.Control style={{ flex: 1 }}><Title order={4}>{title}</Title>{line && <Text fz="sm" fw={400}>{line}</Text>}</Accordion.Control>
      {right && <Group gap={6} px="sm" wrap="nowrap">{right}</Group>}
    </Group>
    <Accordion.Panel>{children}</Accordion.Panel>
  </Accordion.Item>
);
