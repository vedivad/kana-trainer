/** Local midnight at the start of `now`'s day. */
export function startOfLocalDay(now: Date): Date {
  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

/** Whether an ISO timestamp falls on the same local calendar day as `now`. */
export function isSameLocalDay(iso: string, now: Date): boolean {
  return startOfLocalDay(new Date(iso)).getTime() === startOfLocalDay(now).getTime();
}
