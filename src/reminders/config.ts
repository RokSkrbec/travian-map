// The address of the reminder service (worker/ in this repo, a Cloudflare Worker). Empty = none: reminders then work only while TravAtlas
// is open, and nothing about phones is shown.
export const SERVICE: string = import.meta.env.VITE_SERVICE ?? 'https://travatlas-reminders.rokskrbec.workers.dev';
