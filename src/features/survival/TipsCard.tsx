'use client';
import { ChevronRight, Lightbulb } from 'lucide-react';
import type { Trail } from '@/types';
import { go } from '@/lib/router';
import type { WeatherRisk } from '@/lib/weather/assess';
import { tipsFor } from './tips';

export function TipsCard({ trail, risks, now }: { trail: Trail; risks: WeatherRisk[]; now: number }) {
  return (
    <section aria-label="Dicas para esta trilha">
      <h3 className="row"><Lightbulb size={22} aria-hidden />Dicas para esta trilha</h3>
      <ul className="rows" style={{ marginTop: 8 }}>{tipsFor(trail, now, risks).map((t) => (
        <li key={t.id}><button className="tip" onClick={() => go('sobrevivencia', t.article)}><span className="fill">{t.text}</span><ChevronRight size={22} aria-hidden /></button></li>
      ))}</ul>
    </section>
  );
}
