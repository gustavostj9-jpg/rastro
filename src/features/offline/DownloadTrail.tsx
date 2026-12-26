'use client';
import { useEffect, useMemo } from 'react';
import { CircleCheck, Download } from 'lucide-react';
import type { Trail } from '@/types';
import { Note } from '@/components/ui';
import { fmtBytes, fmtDate } from '@/lib/geo/format';
import { planTrail } from '@/lib/offline/regions';
import { cancelDownload, downloadTrail, refreshRegions, useDownloads } from './downloads';

export function DownloadTrail({ trail }: { trail: Trail }) {
  const { regions, job, lastError } = useDownloads();
  useEffect(() => { void refreshRegions(); }, []);
  const plan = useMemo(() => { try { return planTrail(trail); } catch { return null; } }, [trail]);
  const region = regions?.find((r) => r.id === `trail:${trail.id}`);
  if (!plan) return <Note>Trilha longa demais para baixar de uma vez. Baixe por área, na aba Offline.</Note>;
  return (
    <div className="stack">
      {job ? <Progress /> : region?.status === 'ready'
        ? <p className="row"><CircleCheck size={24} color="var(--user)" aria-hidden /><span className="fill"><b>Salva para uso offline</b><br /><span className="small muted">{fmtBytes(region.bytes)}, {fmtDate(region.updatedAt)}</span></span></p>
        : <button className="btn alt" onClick={() => void downloadTrail(trail)}><Download size={21} aria-hidden />{region ? 'Continuar download' : `Baixar para offline (~${fmtBytes(plan.estimatedBytes)})`}</button>}
      {lastError && <Note>{lastError}</Note>}
    </div>
  );
}

export function Progress() {
  const job = useDownloads((s) => s.job);
  if (!job) return null;
  return (
    <div role="status">
      <div className="row"><span className="fill"><b>Baixando {job.name}</b><br /><span className="small muted num">{job.done} de {job.total} partes{job.bytes > 0 && `, ${fmtBytes(job.bytes)}`}</span></span><button className="link" onClick={cancelDownload}>Parar</button></div>
      <progress value={job.done} max={job.total} aria-label="Progresso do download" />
    </div>
  );
}
