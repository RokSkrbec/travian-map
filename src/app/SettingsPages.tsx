// The pages under Settings.
import { Button, Card, Group, Text } from '@mantine/core';
import { IconDownload, IconUpload } from '@tabler/icons-react';
import { Page } from '../components/Page';
import { RemindersSection } from '../features/dashboard/RemindersSection';
import { SectionLook } from '../features/dashboard/Section';
import { useBackup } from './useBackup';

export const RemindersPage = () => <SectionLook look="page"><RemindersSection phone={false} /></SectionLook>;

export function BackupPage() {
  const { exp, choose, input } = useBackup();
  return (
    <Page title="Backup" note="your settings are kept in this browser only" maw={1200}>
      <Card withBorder maw={640}>
        <Text fz="sm">Clearing the browser's data deletes your villages, farm lists, oasis data, attack plans, filters and other settings. Export them to a file now and then, or to move them to another browser. All worlds are included; the editor token for the alliance plans is left out.</Text>
        <Group gap="xs" mt="md">
          <Button size="sm" leftSection={<IconDownload size={16} />} onClick={exp}>Export to a file</Button>
          <Button size="sm" variant="default" leftSection={<IconUpload size={16} />} onClick={choose}>Import from a file…</Button>
        </Group>
      </Card>
      {input}
    </Page>
  );
}
