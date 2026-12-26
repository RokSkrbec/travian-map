import '@mantine/core/styles.css';
import '../app/app.css';
import { localStorageColorSchemeManager, MantineProvider } from '@mantine/core';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { theme } from '../theme';
import { Companion } from './Companion';

document.body.style.overflow = 'auto';   // app.css is made for the full app, which scrolls inside
const schemeManager = localStorageColorSchemeManager({ key: 'travian-rog-x2-theme' });
createRoot(document.getElementById('root')!).render(<StrictMode><MantineProvider theme={theme} colorSchemeManager={schemeManager} defaultColorScheme="auto"><Companion /></MantineProvider></StrictMode>);
