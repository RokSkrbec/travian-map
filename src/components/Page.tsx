// The frame of a page: its title, a line about it, the actions on the right.
import { Group, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';

export const Page = ({ title, note, right, maw = 1600, children }: { title: string; note?: ReactNode; right?: ReactNode; maw?: number; children: ReactNode }) => (
  <Stack gap="md" p="md" maw={maw} mx="auto">
    <Group justify="space-between" wrap="wrap" gap="sm">
      <Group gap="sm" align="baseline"><Title order={2}>{title}</Title>{note && <Text fz="sm" c="dimmed">{note}</Text>}</Group>
      {right && <Group gap={6} wrap="wrap">{right}</Group>}
    </Group>
    <div>{children}</div>
  </Stack>
);
