'use client';
import { useEffect, useMemo, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';
import { Dialog, Note, Options } from '@/components/ui';
import { closeModal, toast } from '@/components/ui-store';
import { shrinkPhoto, submitReport } from '@/lib/community/service';
import { MAX_NOTE, MAX_PHOTOS, REPORT_KINDS, REPORT_LABEL, type ReportKind } from '@/lib/community/types';
import { STALE_FIX_MS } from '@/lib/gps/quality';
import { useSession } from '@/lib/session/store';
import { syncNow } from '@/lib/sync/engine';

export function ReportDialog({ trailId, name }: { trailId: string; name: string }) {
  const fix = useSession((s) => s.fix);
  const [openedAt] = useState(() => Date.now());
  const near = fix && openedAt - fix.timestamp < STALE_FIX_MS && fix.accuracy <= 100 ? fix : null;
  const [kind, setKind] = useState<ReportKind>('info');
  const [note, setNote] = useState('');
  const [photos, setPhotos] = useState<ArrayBuffer[]>([]);
  const [here, setHere] = useState(false);
  const [busy, setBusy] = useState(false);
  const urls = useMemo(() => photos.map((p) => URL.createObjectURL(new Blob([p], { type: 'image/jpeg' }))), [photos]);
  useEffect(() => () => urls.forEach((u) => URL.revokeObjectURL(u)), [urls]);

  const add = async (files: FileList | null) => {
    setBusy(true);
    for (const f of [...(files ?? [])].slice(0, MAX_PHOTOS - photos.length)) {
      try { const p = await shrinkPhoto(f); setPhotos((old) => [...old, p].slice(0, MAX_PHOTOS)); } catch { toast('Uma foto não pôde ser lida.'); }
    }
    setBusy(false);
  };
  const send = async () => {
    setBusy(true);
    try {
      await submitReport({ id: crypto.randomUUID(), trailId, trailName: name, kind, note: note.trim(), photos, lat: here && near ? near.lat : null, lon: here && near ? near.lon : null, createdAt: Date.now() });
      closeModal();
      toast(navigator.onLine ? 'Aviso salvo. Enviando.' : 'Aviso salvo. Será enviado quando houver internet.');
      void syncNow(true);
    } catch { toast('Não foi possível salvar o aviso.'); setBusy(false); }
  };
  const empty = kind === 'info' && !note.trim() && !photos.length;
  return (
    <Dialog title="Avisar sobre a trilha" onClose={closeModal}>
      <p className="muted">{name}</p>
      {(kind === 'danger' || kind === 'closed') && <Note title="Alguém em perigo agora?">Este aviso não chama socorro. Ligue 112.</Note>}
      <Options legend="O que você viu" value={[kind]} onChange={setKind} options={REPORT_KINDS.map((k) => [k, REPORT_LABEL[k]] as const)} />
      <label><b>Detalhes</b><textarea rows={3} maxLength={MAX_NOTE} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Onde fica e como está" /></label>
      <div>
        <div className="photos">{urls.map((u, i) => (
          // eslint-disable-next-line @next/next/no-img-element
          <button key={u} onClick={() => setPhotos(photos.filter((_, j) => j !== i))} aria-label={`Remover foto ${i + 1}`}><img src={u} alt="" /><X size={22} aria-hidden /></button>
        ))}</div>
        {photos.length < MAX_PHOTOS && <label className="btn alt"><ImagePlus size={21} aria-hidden />{photos.length ? 'Mais fotos' : 'Adicionar fotos'}<input className="vh" type="file" accept="image/*" multiple onChange={(e) => { void add(e.target.files); e.target.value = ''; }} /></label>}
      </div>
      {near && <Options legend="Local do aviso" value={[here ? 1 : 0]} options={[[0, 'Trilha em geral'], [1, 'Onde estou agora']]} onChange={(v) => setHere(v === 1)} />}
      <p className="small muted">O aviso é público e mostra seu primeiro nome{here ? ' e o ponto onde você está' : ''}. A localização embutida nas fotos é removida. Não fotografe pessoas sem autorização.</p>
      <button className="btn" disabled={busy || empty} onClick={() => void send()}>{busy ? 'Aguarde' : 'Publicar aviso'}</button>
    </Dialog>
  );
}
