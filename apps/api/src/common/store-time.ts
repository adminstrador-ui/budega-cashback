/** Dia da semana e "HH:MM" no fuso da loja. */
export function storeLocalTime(date: Date, timeZone: string) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone, weekday: 'short', hour: '2-digit', minute: '2-digit', hour12: false,
  }).formatToParts(date);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  const weekday = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday'));
  const hour = get('hour') === '24' ? '00' : get('hour');
  return { weekday, hhmm: `${hour}:${get('minute')}` };
}

/** Início e fim (UTC) de um dia "YYYY-MM-DD" no fuso da loja. */
export function storeDayRange(day: string, timeZone: string) {
  const probe = new Date(`${day}T12:00:00Z`);
  const tzName = new Intl.DateTimeFormat('en-US', { timeZone, timeZoneName: 'longOffset' })
    .formatToParts(probe).find((p) => p.type === 'timeZoneName')?.value ?? 'GMT';
  const offset = tzName.replace('GMT', '') || '+00:00';
  const start = new Date(`${day}T00:00:00${offset}`);
  return { start, end: new Date(start.getTime() + 24 * 3600_000) };
}
