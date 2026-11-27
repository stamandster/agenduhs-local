/** The last local calendar day on which a new meeting may be scheduled. */
export function latestMeetingDay(now: Date) {
  const year = now.getFullYear() + 1;
  const month = now.getMonth();
  const day = Math.min(now.getDate(), new Date(year, month + 1, 0).getDate());
  return new Date(year, month, day);
}

export function exceedsMeetingScheduleLimit(date: Date, now: Date) {
  const latest = latestMeetingDay(now);
  const dayAfter = new Date(latest.getFullYear(), latest.getMonth(), latest.getDate() + 1);
  return date >= dayAfter;
}
