'use client';
import { useState } from 'react';
import { ChevronDown, ChevronLeft, ChevronUp } from 'lucide-react';
import type { Trail } from '@/types';
import { DifficultyTag, Metric, Note, StatusTag } from '@/components/ui';
import { fmtDateTime, fmtDistance, fmtDuration, fmtMeters, SHAPE_LABEL, TERRAIN_LABEL } from '@/lib/geo/format';
import { back, go } from '@/lib/router';
import { useSession } from '@/lib/session/store';
import { DownloadTrail } from '@/features/offline/DownloadTrail';
import { WeatherCard, useTrailRisks } from '@/features/weather/WeatherCard';
import { TipsCard } from '@/features/survival/TipsCard';
import { ReportsCard } from '@/features/community/ReportsCard';
import { useNow } from '@/hooks';
import { useTrails } from './store';

const SOURCE_KIND = { official: 'Fonte oficial', community: 'Fonte colaborativa, não oficial', demo: 'Dados inventados para teste' } as const;

export function TrailScreen({ trail: t, id }: { trail: Trail | null; id: string | null }) {
  const missing = useTrails((s) => s.missing === id);
  const active = useSession((s) => !!s.activity);
  const [open, setOpen] = useState(true);
  const pace = useSession((s) => s.prefs.pace);
  const now = useNow(60_000);
  const { risks } = useTrailRisks(t, pace);
  return (
    <section className={`sheet mid ${open ? '' : 'low'}`} aria-label="Trilha">
      <div className="sheet-head">
        <button className="ghost" onClick={() => back()} aria-label="Voltar"><ChevronLeft size={28} /></button>
        <div><h2>{t?.name ?? (missing ? 'Trilha indisponível' : 'Carregando')}</h2></div>
        <button className="ghost" onClick={() => setOpen(!open)} aria-expanded={open} aria-label={open ? 'Ver mais mapa' : 'Ver detalhes'}>{open ? <ChevronDown size={28} /> : <ChevronUp size={28} />}</button>
      </div>
      <div className="sheet-body">
        {!t && missing && <Note title="Não deu para abrir">Esta trilha não está salva no aparelho e a fonte não respondeu.</Note>}
        {t && (
          <>
            {t.source.kind === 'demo' && <Note title="Trilha fictícia">O traçado foi inventado para desenvolvimento e não existe no terreno. Não tente percorrer.</Note>}
            {t.status === 'closed' && <Note tone="danger" title="Trilha fechada">Informado por {t.source.label}. Não entre.</Note>}
            <button className="btn big" onClick={() => go('expedicao', t.id)} disabled={active}>{active ? 'Já há uma atividade em andamento' : 'Preparar saída'}</button>
            <DownloadTrail trail={t} />
            <WeatherCard trail={t} risks={risks} />
            <dl className="metrics">
              <Metric label="Distância">{fmtDistance(t.distanceM)}</Metric>
              <Metric label="Duração estimada">{fmtDuration(t.durationMin * pace)}</Metric>
              <Metric label="Subida">{fmtMeters(t.elevation.gainM)}</Metric>
              <Metric label="Descida">{fmtMeters(t.elevation.lossM)}</Metric>
            </dl>
            {t.elevation.gainM == null && <p className="small muted">Desnível indisponível. A duração considera terreno plano: com subidas leva mais.</p>}
            <p className="tags"><StatusTag value={t.status} /><DifficultyTag value={t.difficulty} estimated={t.difficultyEstimated} /><span className="tag">{SHAPE_LABEL[t.shape]}</span><span className="tag">{TERRAIN_LABEL[t.terrain]}</span></p>
            {t.summary && <p>{t.summary}</p>}
            {t.elevation.profile.length > 2 && <Profile trail={t} />}
            <TipsCard trail={t} risks={risks} now={now} />
            {t.warnings.map((w) => (
              <Note key={w.id} tone={w.severity === 'danger' ? 'danger' : w.severity === 'info' ? 'plain' : 'warn'} title={w.title}>{w.detail} {w.url && <a href={w.url} target="_blank" rel="noreferrer">Consultar</a>} <span className="small">({w.source}{w.official ? '' : ', não oficial'})</span></Note>
            ))}
            <ReportsCard trail={t} />
            <p className="small muted">
              {t.unnamed && <>Sem nome na fonte ({t.sourceId}); o nome acima foi composto pelo app.<br /></>}
              {SOURCE_KIND[t.source.kind]}: {t.source.label}{t.source.licence && `, ${t.source.licence}`}.<br />
              Conferido em {fmtDateTime(t.lastChecked)}{t.lastUpdated && `. Alterado na fonte em ${fmtDateTime(t.lastUpdated)}`}.
              {t.officialSourceUrl && <> <a href={t.officialSourceUrl} target="_blank" rel="noreferrer">Página da fonte</a></>}
            </p>
          </>
        )}
      </div>
    </section>
  );
}

function Profile({ trail }: { trail: Trail }) {
  const { profile, minM, maxM } = trail.elevation;
  const lo = minM ?? 0, span = Math.max(50, (maxM ?? 0) - lo);
  const total = profile[profile.length - 1]![0] || 1;
  const pts = profile.map(([d, a]) => `${((d / total) * 320).toFixed(1)},${(84 - ((a - lo) / span) * 76).toFixed(1)}`);
  return (
    <figure>
      <svg className="profile" viewBox="0 0 320 92" preserveAspectRatio="none" role="img" aria-label={`Perfil de altitude, de ${fmtMeters(minM)} a ${fmtMeters(maxM)}`}>
        <path d={`M0,92 L${pts.join(' L')} L320,92 Z`} fill="var(--route)" opacity=".18" />
        <polyline points={pts.join(' ')} fill="none" stroke="var(--route)" strokeWidth="2.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <figcaption className="small muted num">Altitude de {fmtMeters(minM)} a {fmtMeters(maxM)}</figcaption>
    </figure>
  );
}
