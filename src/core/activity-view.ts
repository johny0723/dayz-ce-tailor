import type { AgentStatus } from './agent';

export function rotationHealth(active:boolean,status?:AgentStatus,interval=5,now=Date.now()) {
  if (!active) return 'stopped';
  if (!status) return 'starting';
  const heartbeat=Date.parse(status.heartbeat);
  if (!Number.isFinite(heartbeat) || now-heartbeat>Math.max(30000,interval*3000)) return 'stale';
  return status.stage==='stopped'?'starting':status.stage;
}

export const healthLabels = {
  stopped:'Zatrzymany', starting:'Uruchamianie', stale:'Brak sygnału',
  waiting:'Oczekuje na zapis', working:'Przygotowuje XML', blocked:'Zapis zablokowany',
};

