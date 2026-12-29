import type { Schedule, ScheduleWindow } from './model';
const time = (text: string, end = false) => {
  if (end && text === '24:00') return 1440;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) throw new Error(`Nieprawidłowa godzina: ${text}`);
  const [hours,minutes] = text.split(':').map(Number); return hours * 60 + minutes;
};
export function validateSchedule(schedule: Schedule, setIds: string[]): void {
  if (!schedule || typeof schedule.timezone !== 'string' || !Array.isArray(schedule.windows)) throw new Error('Nieprawidłowy harmonogram.');
  new Intl.DateTimeFormat('en',{ timeZone: schedule.timezone }).format();
  if (schedule.fallback && !setIds.includes(schedule.fallback)) throw new Error('Nieznany set domyślny.');
  const ids = new Set<string>();
  for (const item of schedule.windows) {
    if (!item || typeof item.id !== 'string' || ids.has(item.id) || !setIds.includes(item.setId) || !Array.isArray(item.days) || !item.days.length || !item.days.every(n => Number.isInteger(n) && n >= 0 && n <= 6) || !Number.isSafeInteger(item.priority)) throw new Error('Nieprawidłowe okno harmonogramu.');
    ids.add(item.id);
    if (time(item.start) === time(item.end,true)) throw new Error('Początek i koniec okna są identyczne. Dla całego dnia użyj 00:00–24:00.');
    for (const date of [item.dateFrom,item.dateTo]) if (date && (!/^\d{4}-\d{2}-\d{2}$/.test(date) || new Date(date).toISOString().slice(0,10) !== date)) throw new Error('Nieprawidłowa data harmonogramu.');
    if (item.dateFrom && item.dateTo && item.dateFrom > item.dateTo) throw new Error('Odwrócony zakres dat.');
  }
}
const formatters = new Map<string,Intl.DateTimeFormat>();
function localClock(instant: Date, timezone: string): { date: string; minute: number; day: number } {
  if (!Number.isFinite(instant.getTime())) throw new Error('Nieprawidłowy czas.');
  let formatter = formatters.get(timezone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-CA',{ timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    if (formatters.size > 32) formatters.clear();
    formatters.set(timezone,formatter);
  }
  const parts = formatter.formatToParts(instant);
  const get = (type: string) => parts.find(part => part.type === type)!.value;
  const date = `${get('year')}-${get('month')}-${get('day')}`;
  return { date, minute: Number(get('hour')) * 60 + Number(get('minute')), day: new Date(date + 'T12:00:00Z').getUTCDay() };
}
function contains(item: ScheduleWindow, clock: ReturnType<typeof localClock>): boolean {
  const start = time(item.start), end = time(item.end,true);
  let date = clock.date, day = clock.day;
  if (start < end) { if (clock.minute < start || clock.minute >= end) return false; }
  else {
    if (clock.minute >= start) { /* anchored to this day */ }
    else if (clock.minute < end) { date = new Date(Date.parse(clock.date + 'T12:00:00Z') - 86400000).toISOString().slice(0,10); day = (day + 6) % 7; }
    else return false;
  }
  return item.days.includes(day) && (!item.dateFrom || date >= item.dateFrom) && (!item.dateTo || date <= item.dateTo);
}
export function selectSet(schedule: Schedule, instant: Date): { setId?: string; windowId?: string; conflict: string[] } {
  const clock = localClock(instant,schedule.timezone);
  const matches = schedule.windows.filter(item => contains(item,clock)).sort((a,b) => b.priority - a.priority);
  if (!matches.length) return { setId: schedule.fallback, conflict: [] };
  const winners = matches.filter(item => item.priority === matches[0].priority);
  if (winners.length > 1) return { conflict: winners.map(item => item.id) };
  return { setId: winners[0].setId, windowId: winners[0].id, conflict: [] };
}
// Wall-clock policy: a skipped DST time never occurs; repeated minutes match on both occurrences.
export function upcoming(schedule: Schedule, from: Date, hours = 168): { at: string; setId?: string; conflict: string[] }[] {
  if (!Number.isFinite(hours) || hours <= 0 || hours > 744) throw new Error('Zakres kalendarza musi wynosić 1–744 godzin.');
  const transitions: ReturnType<typeof upcoming> = [];
  let previous = '';
  const start = Math.floor(from.getTime() / 60000) * 60000;
  for (let minute = 0; minute <= hours * 60; minute++) {
    const instant = new Date(start + minute * 60000);
    const selection = selectSet(schedule,instant);
    const key = JSON.stringify(selection);
    if (key !== previous) transitions.push({ at: instant.toISOString(), setId: selection.setId, conflict: selection.conflict });
    previous = key;
  }
  return transitions;
}
