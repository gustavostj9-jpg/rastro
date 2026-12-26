'use client';
import { ChevronLeft, ChevronRight, Siren, Undo2 } from 'lucide-react';
import { openModal } from '@/components/ui-store';
import { Note } from '@/components/ui';
import { back, go } from '@/lib/router';
import { useSession } from '@/lib/session/store';
import { DISCLAIMER, GUIDE, GUIDE_NOTE, type GuideArticle } from './content';

export function SurvivalScreen({ article }: { article: string | null }) {
  const a = GUIDE.find((x) => x.id === article);
  // A chave zera a rolagem ao trocar de artigo.
  return a ? <Article key={a.id} a={a} /> : <Index />;
}

const EmergencyButton = () => <button className="btn big stop" onClick={() => openModal('emergency')}><Siren size={28} aria-hidden />Emergência: 112, 15, 18</button>;

function Index() {
  const group = (title: string, list: GuideArticle[]) => (
    <div className="block">
      <h2>{title}</h2>
      <ul className="rows">{list.map((a) => (
        <li key={a.id}><button className="guide-item" onClick={() => go('sobrevivencia', a.id)}><span className="fill">{a.title}<small>{a.lead}</small></span><ChevronRight size={24} aria-hidden /></button></li>
      ))}</ul>
    </div>
  );
  return (
    <div className="page">
      <h1>Sobrevivência</h1>
      <EmergencyButton />
      {group('Agora', GUIDE.filter((a) => a.urgent))}
      {group('Saber e prevenir', GUIDE.filter((a) => !a.urgent))}
      <p className="small muted">{GUIDE_NOTE} Este guia abre sem internet.</p>
      <p className="small muted">{DISCLAIMER}</p>
    </div>
  );
}

function Article({ a }: { a: GuideArticle }) {
  const active = useSession((s) => !!s.activity);
  return (
    <article className="page">
      <div className="page-head"><button className="ghost" onClick={() => back('sobrevivencia')} aria-label="Voltar"><ChevronLeft size={28} /></button><h1>{a.title}</h1></div>
      <p style={{ fontSize: 20, fontWeight: 600 }}>{a.lead}</p>
      {a.id === 'lost' && active && <button className="btn big" onClick={() => openModal('return')}><Undo2 size={28} aria-hidden />Voltar ao início</button>}
      <div className="block"><h2>O que fazer</h2><ol className="steps">{a.steps.map((s) => <li key={s}>{s}</li>)}</ol></div>
      {a.avoid && <div className="block"><h2>Evite</h2><ul className="avoid">{a.avoid.map((s) => <li key={s}>{s}</li>)}</ul></div>}
      {a.callWhen && <Note tone="danger" title="Peça socorro">{a.callWhen}</Note>}
      <EmergencyButton />
      <p className="small muted">{GUIDE_NOTE}</p>
    </article>
  );
}
