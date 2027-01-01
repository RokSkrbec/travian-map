// The Mantine theme: a brand colour the user can pick, compact controls for a data-heavy app, system font.
// "green" stays what it is, whatever the brand colour: it means good (growing, done, on time), as red means bad.
import { createTheme, type MantineColorsTuple } from '@mantine/core';
import { shadesOf } from './lib/shades';

export const GREEN: MantineColorsTuple = ['#e9fbef', '#d6f3df', '#ace6be', '#7ed99b', '#58ce7d', '#3fc76a', '#30c35f', '#21ac4f', '#159944', '#008437'];

/** the theme for a picked colour ("#rrggbb"), or for the app's own green */
export const themeOf = (color: string | null) => createTheme({
  primaryColor: 'brand',
  colors: { green: GREEN, brand: color ? shadesOf(color, GREEN) : GREEN },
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
