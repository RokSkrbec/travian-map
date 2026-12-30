// The Dashboard's tools as pages of their own, under My villages.
import { Alert, Button, Stack, Text, Title } from '@mantine/core';
import type { ReactNode } from 'react';
import { setPage } from '../../app/store';
import { readStored, useStored } from '../../data/storage';
import { loadBuilder, type BState } from '../builder/state';
import { CheapestCp } from './CheapestCp';
import { GoingAway } from './GoingAway';
import { NextVillage } from './NextVillage';
import { Cards, SectionLook } from './Section';
import { Settling } from './Settling';

export function WithVillages({ title, children }: { title: string; children: (st: BState) => ReactNode }) {
  const [st] = useStored('builder', loadBuilder);
  if (readStored<unknown>('builder', null) != null) return children(st);
  return (
    <Stack gap="md" p="md" maw={1200} mx="auto"><Title order={2}>{title}</Title>
      <Alert title="No villages yet"><Text fz="sm" mb="sm">This works with the villages in your build plans. Add them under My account first.</Text>
        <Button onClick={() => setPage('account')}>Add my villages</Button></Alert></Stack>);
}
export const AwayPage = () => <WithVillages title="Going away?">{st => <SectionLook look="page"><GoingAway st={st} /></SectionLook>}</WithVillages>;
export const CulturePage = () => (
  <WithVillages title="Culture and settling">{st => (
    <Stack gap="md" p="md" maw={1200} mx="auto"><Title order={2}>Culture and settling</Title>
      <Cards><NextVillage list={st.v} /><Settling st={st} phone={false} /><CheapestCp st={st} /></Cards></Stack>)}</WithVillages>
);
