'use client';
import { go } from '@/lib/router';
import type { Screen } from '@/lib/screens';

const TABS: [Screen, string][] = [['minha-trilha', 'Caminhadas'], ['conquistas', 'Conquistas'], ['conta', 'Conta']];
export function ProfileTabs({ current }: { current: Screen }) {
  return (
    <div className="tabs" role="group" aria-label="Seções">
      {TABS.map(([s, label]) => <button key={s} aria-current={s === current ? 'page' : undefined} onClick={() => go(s, undefined, true)}>{label}</button>)}
    </div>
  );
}
