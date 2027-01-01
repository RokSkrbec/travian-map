import '@mantine/core/styles.css';
import '../app/app.css';
import { localStorageColorSchemeManager, MantineProvider } from '@mantine/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { useBrandTheme } from '../app/brand';
import { Companion } from './Companion';

document.body.style.overflow = 'auto';   // app.css is made for the full app, which scrolls inside
const schemeManager = localStorageColorSchemeManager({ key: 'travian-rog-x2-theme' });
const App = () => <MantineProvider theme={useBrandTheme()} colorSchemeManager={schemeManager} defaultColorScheme="auto"><Companion /></MantineProvider>;
createRoot(document.getElementById('root')!).render(<StrictMode><App /></StrictMode>);
