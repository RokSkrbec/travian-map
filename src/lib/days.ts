// Snapshot dates ("YYYY-MM-DD", the day map.sql was downloaded).
export const dayNum = (d: string) => Date.UTC(+d.slice(0, 4), +d.slice(5, 7) - 1, +d.slice(8, 10)) / 864e5;
/** map.sql is made around midnight UTC, so the snapshot downloaded on day D shows the world at the end of D-1. */
export const dayOf = (d: string) =>
  new Date((dayNum(d) - 1) * 864e5).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });
