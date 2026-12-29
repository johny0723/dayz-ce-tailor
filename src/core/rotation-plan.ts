export interface RotationPlan { timezone: string; times: string[]; leadMinutes: number }
export interface RotationSlot { cycle: string; restartAt: string; prepareAt: string }
export function validateRotationPlan(plan: RotationPlan): void {
  if (!plan || typeof plan.timezone!=='string' || !Array.isArray(plan.times) || !plan.times.length || plan.times.length>24 || new Set(plan.times).size!==plan.times.length || !plan.times.every(t => typeof t==='string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(t)) || !Number.isInteger(plan.leadMinutes) || plan.leadMinutes<1 || plan.leadMinutes>120) throw new Error('Podaj różne godziny HH:MM i wyprzedzenie od 1 do 120 minut.');
  new Intl.DateTimeFormat('en',{ timeZone: plan.timezone }).format();
  const minutes = plan.times.map(t => Number(t.slice(0,2))*60+Number(t.slice(3))).sort((a,b)=>a-b);
  if (minutes.some((t,i) => ((minutes[(i+1)%minutes.length]-t+1440)%1440 || 1440)<=plan.leadMinutes)) throw new Error('Odstęp między restartami musi być większy niż wyprzedzenie rotacji.');
}
/** Scan actual UTC minutes: nonexistent local DST times are skipped, repeated times run twice. */
export function nextRotationSlot(plan: RotationPlan, now: Date): RotationSlot {
  validateRotationPlan(plan);
  if (!Number.isFinite(now.getTime())) throw new Error('Nieprawidłowy czas rotacji.');
  const formatter = new Intl.DateTimeFormat('en-GB',{ timeZone: plan.timezone,hour: '2-digit',minute: '2-digit',hourCycle: 'h23' });
  const first = Math.floor(now.getTime()/60000)*60000+60000;
  let previous = -Infinity;
  for (let at=first-(plan.leadMinutes+2)*60000;at<first;at+=60000) {
    if (plan.times.includes(formatter.format(new Date(at)))) previous = at;
  }
  for (let at=first;at<=first+49*3600000;at+=60000) {
    if (!plan.times.includes(formatter.format(new Date(at)))) continue;
    const restartAt = new Date(at).toISOString();
    // DST may shorten the actual interval. Leave the preceding restart minute untouched.
    return { cycle: 'planned-restart:'+restartAt,restartAt,prepareAt: new Date(Math.max(at-plan.leadMinutes*60000,previous+60000)).toISOString() };
  }
  throw new Error('Brak najbliższego terminu restartu.');
}
