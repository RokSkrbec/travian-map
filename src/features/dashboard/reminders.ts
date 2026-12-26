// The Dashboard's reminder settings: celebrations (some minutes before they end), buildings and troop queues.
export interface DashSettings { remind: boolean; lead: number; work: boolean; train: boolean }
export const loadDash = (raw: unknown): DashSettings => {
  const r = (raw ?? {}) as Partial<DashSettings>;
  return { remind: r.remind ?? true, lead: Math.max(0, Math.min(120, Math.round(+(r.lead ?? 0)) || 0)), work: r.work ?? true, train: r.train ?? true };
};
