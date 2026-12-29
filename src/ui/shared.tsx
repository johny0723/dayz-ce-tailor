import type { AtlasBridge } from '../core/model';
declare global { interface Window { atlas?: AtlasBridge } }
export const number = (value: number | undefined) => value === undefined ? '—' : new Intl.NumberFormat('pl-PL').format(value);
export function Empty({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="empty"><h2>{title}</h2><p>{children}</p></div>;
}
export function Pager({ page, total, size = 50, change }: { page: number; total: number; size?: number; change: (page: number) => void }) {
  return <div className="pager"><span>{total ? number(page * size + 1) : 0}–{number(Math.min((page + 1) * size,total))} z {number(total)}</span><div className="actions"><button disabled={!page} onClick={() => change(page - 1)}>Poprzednie</button><button disabled={(page + 1) * size >= total} onClick={() => change(page + 1)}>Następne</button></div></div>;
}
