// The Mantine theme: green brand, compact controls for a data-heavy app, system font.
import { createTheme, type MantineColorsTuple } from '@mantine/core';

const green: MantineColorsTuple = ['#e9fbef', '#d6f3df', '#ace6be', '#7ed99b', '#58ce7d', '#3fc76a', '#30c35f', '#21ac4f', '#159944', '#008437'];

export const theme = createTheme({
  primaryColor: 'green',
  colors: { green },
  primaryShade: { light: 7, dark: 6 },
  defaultRadius: 'sm',
  fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
  headings: { fontFamily: 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif' },
  cursorType: 'pointer',
  components: {
    Button: { defaultProps: { size: 'xs' } },
    TextInput: { defaultProps: { size: 'xs' } },
    NumberInput: { defaultProps: { size: 'xs' } },
    Select: { defaultProps: { size: 'xs' } },
    Tooltip: { defaultProps: { openDelay: 300, withArrow: true } },
  },
});
