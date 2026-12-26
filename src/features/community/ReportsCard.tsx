'use client';
import { useEffect } from 'react';
import { Camera, Flag, ThumbsUp, Trash2 } from 'lucide-react';
import type { Trail } from '@/types';
import { Note } from '@/components/ui';
import { openModal, toast } from '@/components/ui-store';
import { useNow } from '@/hooks';
import { useAccount } from '@/lib/account/store';
import { discardDraft, loadOutbox, loadReports, removeReport, useCommunity, vote } from '@/lib/community/service';
import { REPORT_LABEL, type TrailReport } from '@/lib/community/types';
import { fmtAge, fmtDate, fmtDateTime } from '@/lib/geo/format';
import { go } from '@/lib/router';

const SERIOUS = new Set(['closed', 'danger']);

export function ReportsCard({ trail }: { trail: Trail }) {
  const server = useAccount((s) => s.server);
  const user = useAccount((s) => s.user);
  const entry = useCommunity((s) => s.byTrail[trail.id]);
  const drafts = useCommunity((s) => s.outbox).filter((d) => d.trailId === trail.id);
  useEffect(() => { void loadReports(trail.id); void loadOutbox().catch(() => undefined); }, [trail.id]);
  // Servidor sem banco: não oferecer o que não funciona.
  if (server && !server.accounts) return null;
  return (
    <section className="stack" aria-label="Avisos e fotos">
      <h3>Avisos e fotos</h3>
      <button className="btn alt" onClick={() => (user ? openModal({ report: trail.id, name: trail.name }) : go('conta'))}><Camera size={21} aria-hidden />{user ? 'Avisar ou enviar foto' : 'Entre para avisar ou enviar foto'}</button>
      {drafts.map((d) => <Note key={d.id} tone="plain" icon={<Camera size={22} aria-hidden />} title={`${REPORT_LABEL[d.kind]}: aguardando envio`} action={<button className="link" onClick={() => void discardDraft(d.id)}>Descartar</button>}>{d.note || `${d.photos.length} foto(s)`}</Note>)}
      {entry?.reports.length ? (
        <>
          <ul className="rows">{entry.reports.map((r) => <Report key={r.id} r={r} signedIn={!!user} />)}</ul>
          <p className="small muted">Escrito por quem passou por aqui, sem verificação oficial. Visto em {fmtDateTime(entry.savedAt)}.</p>
        </>
      ) : <p className="muted">{entry ? 'Nenhum aviso recente. Se passou por aqui, conte como está.' : 'Os avisos aparecem com internet.'}</p>}
    </section>
  );
}

function Report({ r, signedIn }: { r: TrailReport; signedIn: boolean }) {
  const now = useNow(60_000);
  const run = (p: Promise<void>, ok: string) => void p.then(() => toast(ok), (e: unknown) => toast(e instanceof Error ? e.message : 'Não foi possível agora.'));
  return (
    <li>
      <p style={SERIOUS.has(r.kind) ? { color: 'var(--danger)' } : undefined}><b>{REPORT_LABEL[r.kind]}</b></p>
      {r.note && <p>{r.note}</p>}
      {r.photos.length > 0 && <div className="photos">{r.photos.map((id) => (
        // eslint-disable-next-line @next/next/no-img-element
        <button key={id} onClick={() => openModal({ photo: id })} aria-label="Ampliar foto"><img src={`/api/photos/${id}`} alt={`Foto do aviso: ${REPORT_LABEL[r.kind]}`} loading="lazy" /></button>
      ))}</div>}
      <p className="small muted">{r.author}, {fmtAge(Date.parse(r.createdAt), now)} ({fmtDate(r.createdAt)}){r.confirmations > 0 && `. ${r.confirmations} ${r.confirmations === 1 ? 'pessoa confirmou' : 'pessoas confirmaram'}`}</p>
      {signedIn && (r.mine
        ? <button className="mini" onClick={() => run(removeReport(r), 'Aviso apagado')}><Trash2 size={18} aria-hidden />Apagar</button>
        : <div className="row">
            <button className="mini" disabled={r.confirmedByMe} onClick={() => run(vote(r, 'confirm'), 'Obrigado por confirmar')}><ThumbsUp size={18} aria-hidden />{r.confirmedByMe ? 'Você confirmou' : 'Ainda está assim'}</button>
            <button className="mini" onClick={() => run(vote(r, 'flag'), 'Denúncia registrada')}><Flag size={18} aria-hidden />Denunciar</button>
          </div>)}
    </li>
  );
}
