'use client';
import { useCallback, useEffect, useState } from 'react';
import { ChevronLeft } from 'lucide-react';
import type { OfflineRegion, Trail } from '@/types';
import { CheckIcon, Note } from '@/components/ui';
import { toast, useUi } from '@/components/ui-store';
import { GPS_ERROR_TEXT, turnOnGps } from '@/components/GpsPill';
import { DownloadTrail } from '@/features/offline/DownloadTrail';
import { useDownloads } from '@/features/offline/downloads';
import { DISCLAIMER, GUIDE_VERSION } from '@/features/survival/content';
import { RiskNotes, useTrailRisks } from '@/features/weather/WeatherCard';
import { useBattery, useNow } from '@/hooks';
import { evaluateChecklist, regionCovers } from '@/lib/expedition/checklist';
import { db, storageInfo } from '@/lib/offline/db';
import { auditRegion, listRegions, savedTrail } from '@/lib/offline/regions';
import { usePwa } from '@/lib/pwa/register';
import { back, go } from '@/lib/router';
import { startActivity } from '@/lib/session/recorder';
import { useSession } from '@/lib/session/store';

export function ExpeditionScreen({ trail, id }: { trail: Trail | null; id: string | null }) {
  const { fix, gpsError, gpsOn, activity } = useSession();
  const offlineReady = usePwa((s) => s.offlineReady);
  const job = useDownloads((s) => s.job);
  const battery = useBattery();
  const now = useNow(2000);
  const [local, setLocal] = useState<{ region: OfflineRegion | null; saved: boolean; guide: boolean; free: number | null } | null>(null);
  const [override, setOverride] = useState(false);

  // Confere os arquivos de verdade, imagem por imagem, e não só o registro de que foram baixados.
  const inspect = useCallback(async () => {
    if (!trail) return;
    try {
      const mine = (await listRegions()).filter((r) => r.trailIds.includes(trail.id) || regionCovers(r, trail));
      const audited = (await Promise.all(mine.map((r) => auditRegion(r.id)))).filter((r) => r !== null);
      const guide = await (await db()).get('emergency', 'guide');
      setLocal({
        region: audited.find((r) => regionCovers(r, trail)) ?? audited[0] ?? null,
        saved: !!(await savedTrail(trail.id)), guide: guide?.version === GUIDE_VERSION, free: (await storageInfo())?.free ?? null,
      });
    } catch { setLocal({ region: null, saved: false, guide: false, free: null }); }
  }, [trail]);
  useEffect(() => {
    if (job) return;
    const t = setTimeout(() => void inspect(), 0);
    return () => clearTimeout(t);
  }, [inspect, job]);

  const pace = useSession((s) => s.prefs.pace);
  const { risks, fetchedAt } = useTrailRisks(trail, pace);
  const result = evaluateChecklist({
    weather: fetchedAt ? { risks, fetchedAt } : null,
    now, trail, appCached: offlineReady, fix, gpsError: gpsError ? GPS_ERROR_TEXT[gpsError] : gpsOn ? null : 'Desligado',
    region: local?.region ?? null, trailSaved: local?.saved ?? false, guideSaved: local?.guide ?? false,
    battery: battery.level, charging: battery.charging, freeBytes: local?.free ?? null,
  });
  const { ready, demo, items } = result;
  const closed = trail?.status === 'closed';

  const begin = async () => {
    if (!trail) return;
    const all = (await listRegions().catch(() => [])).filter((r) => regionCovers(r, trail)).map((r) => r.id);
    if (await startActivity(trail, all, ready)) { useUi.setState({ follow: true }); go('minha-trilha', undefined, true); }
    else toast('Já existe uma atividade em andamento.');
  };

  return (
    <div className="page">
      <div className="page-head"><button className="ghost" onClick={() => back()} aria-label="Voltar"><ChevronLeft size={28} /></button><h1>Modo Expedição</h1></div>
      {!id ? <div className="block"><p>Escolha uma trilha para conferir se está tudo pronto.</p><button className="btn" onClick={() => go('')}>Explorar trilhas</button></div> : (
        <>
          <h2>{trail?.name ?? 'Carregando trilha'}</h2>
          <div className={`verdict ${ready ? (demo ? 'demo' : 'ready') : result.pending ? 'wait' : ''}`} role="status">
            <h2>{ready ? (demo ? 'Pronto para teste' : 'Pronto para iniciar') : result.pending && items.every((i) => i.status !== 'fail' || !i.critical) ? 'Verificando' : 'Ainda não está pronto'}</h2>
            <p>{ready ? (demo ? 'Trilha fictícia: serve para experimentar o app, não para caminhar.' : 'O essencial está no aparelho. Avise alguém do trajeto e do horário de volta.') : 'Resolva os itens marcados com ✕ antes de sair.'}</p>
          </div>
          <div className="block">
            <ul>{items.map((i) => <li key={i.id} className="check"><CheckIcon status={i.status} /><div><b>{i.label}</b><span className="muted">{i.detail}</span></div></li>)}</ul>
          </div>
          <RiskNotes risks={risks.filter((r) => r.level === 'danger')} />
          {!gpsOn && <button className="btn alt" onClick={turnOnGps}>Ativar GPS</button>}
          {trail && <div className="block"><DownloadTrail trail={trail} /></div>}
          {ready
            ? <button className="btn big" disabled={!!activity} onClick={() => void begin()}>Iniciar trilha</button>
            : closed ? <Note tone="danger" title="Trilha fechada">Escolha outra trilha.</Note>
            : <>
                <button className="btn big" disabled>Iniciar trilha</button>
                {trail && !activity && (override
                  ? <Note tone="danger" title="Sair sem o essencial?">
                      <p>Sem os itens com ✕, o app pode não mostrar mapa ou posição na trilha. Você também leva mapa em papel?</p>
                      <button className="link" onClick={() => void begin()}>Iniciar por minha conta</button>
                    </Note>
                  : <button className="link" onClick={() => setOverride(true)}>Iniciar mesmo assim</button>)}
              </>}
          <p className="small muted">Durante a trilha, mantenha o app aberto e a tela ligada. {DISCLAIMER}</p>
        </>
      )}
    </div>
  );
}
