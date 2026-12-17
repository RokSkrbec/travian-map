// TravAtlas entry: Web Awesome (theme, utilities, the components the shell uses), the app's styles, then the loader.
import '@awesome.me/webawesome/dist/styles/themes/default.css';
import '@awesome.me/webawesome/dist/styles/utilities.css';
import '@awesome.me/webawesome/dist/styles/native.css';   // native buttons, inputs, tables… in Web Awesome's look (a CSS layer, so app rules still win)
import '@awesome.me/webawesome/dist/components/button/button.js';
import '@awesome.me/webawesome/dist/components/details/details.js';
import '@awesome.me/webawesome/dist/components/input/input.js';
import '@awesome.me/webawesome/dist/components/textarea/textarea.js';
import '@awesome.me/webawesome/dist/components/checkbox/checkbox.js';
import '@awesome.me/webawesome/dist/components/switch/switch.js';
import '@awesome.me/webawesome/dist/components/radio-group/radio-group.js';
import '@awesome.me/webawesome/dist/components/radio/radio.js';
import '@awesome.me/webawesome/dist/components/dialog/dialog.js';
import '@awesome.me/webawesome/dist/components/select/select.js';
import '@awesome.me/webawesome/dist/components/option/option.js';
import './styles/legacy.css';
import './styles/theme.css';
import './styles/tabs.css';
import { boot } from './loader.js';

// The app switches light/dark with data-theme on <html>; Web Awesome uses the wa-light / wa-dark classes.
const html = document.documentElement;
const syncScheme = () => {
  const light = html.dataset.theme === 'light';
  html.classList.toggle('wa-light', light);
  html.classList.toggle('wa-dark', !light);
};
syncScheme();
new MutationObserver(syncScheme).observe(html, { attributes: true, attributeFilter: ['data-theme'] });

boot();
