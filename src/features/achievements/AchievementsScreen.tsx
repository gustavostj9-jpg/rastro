'use client';
import { useEffect, useState } from 'react';
import type { Activity } from '@/types';
import { ProfileTabs } from '@/components/ProfileTabs';
import { achievements, records, totals, type Achievement } from '@/lib/achievements';
import { fmtClock, fmtDate, fmtDistance, fmtMeters } from '@/lib/geo/format';
import { listActivities } from '@/lib/offline/activityStore';

const amount = (v: number, unit: Achievement['unit']) => (unit === 'km' ? fmtDistance(v) : unit === 'm' ? fmtMeters(v) : String(Math.floor(v)));

/** Selo em forma de balizagem de trilha: duas faixas, preenchidas quando conquistado. */
const Badge = ({ on }: { on: boolean }) => (
  <svg width="46" height="46" viewBox="0 0 46 46" aria-hidden><rect x="1.500" y="1.500" width="43" height="43" rx="9" fill={on ? '#10201a' : 'none'} stroke={on ? '#ffd21f' : 'var(--line)'} strokeWidth="3" /><rect x="10" y="12" width="26" height="9" rx="2" fill={on ? '#ffd21f' : 'var(--line)'} /><rect x="10" y="25" width="26" height="9" rx="2" fill={on ? '#ff7a1a' : 'var(--line)'} /></svg>
);

export function AchievementsScreen() {
  const [list, setList] = useState<Activity[] | null>(null);
  useEffect(() => { void listActivities().then(setList, () => setList([])); }, []);
  const all = achievements(list ?? []), best = records(list ?? []), sum = totals(list ?? []);
  const earned = all.filter((a) => a.earnedAt != null).sort((a, b) => b.earnedAt! - a.earnedAt!);
  const next = all.filter((a) => a.earnedAt == null).sort((a, b) => b.progress / b.goal - a.progress / a.goal);
  return (
    <div className="page">
      <h1>Conquistas</h1>
      <ProfileTabs current="conquistas" />
      <dl className="metrics">
        <div className="metric"><dt>Caminhadas</dt><dd>{sum.hikes}</dd></div><div className="metric"><dt>Trilhas completas</dt><dd>{sum.trails}</dd></div>
        <div className="metric"><dt>Distância total</dt><dd>{fmtDistance(sum.distanceM)}</dd></div><div className="metric"><dt>Subida total</dt><dd>{fmtMeters(sum.gainM)}</dd></div>
      </dl>
      {best.length > 0 && <div className="block"><h2>Seus recordes</h2><ul className="rows">{best.map((r) => (
        <li key={r.label} className="row"><div className="fill"><b>{r.label}</b><p className="small muted">{r.activity.name}, {fmtDate(r.activity.startedAt)}</p></div><span className="sign" style={{ fontSize: 26 }}>{r.unit === 'ms' ? fmtClock(r.value) : r.label === 'Maior distância' ? fmtDistance(r.value) : fmtMeters(r.value)}</span></li>
      ))}</ul></div>}
      {earned.length > 0 && <div className="block"><h2>Conquistadas</h2><ul className="rows">{earned.map((a) => (
        <li key={a.id} className="row"><Badge on /><div className="fill"><b>{a.title}</b><p className="small muted">{a.detail}. Em {fmtDate(a.earnedAt!)}</p></div></li>
      ))}</ul></div>}
      <div className="block"><h2>{earned.length ? 'Próximas' : 'Para começar'}</h2><ul className="rows">{next.map((a) => (
        <li key={a.id} className="row"><Badge on={false} /><div className="fill"><b>{a.title}</b><p className="small muted">{a.detail}</p>{a.progress > 0 && a.goal > 1 && <><progress value={a.progress} max={a.goal} aria-label={a.title} /><p className="small num">{amount(a.progress, a.unit)} de {amount(a.goal, a.unit)}</p></>}</div></li>
      ))}</ul></div>
      <p className="small muted">Contam caminhadas de 500 m ou mais. Nenhuma conquista vale correr risco: voltar antes também é boa decisão.</p>
    </div>
  );
}
