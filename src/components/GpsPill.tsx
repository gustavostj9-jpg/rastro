'use client';
import { useNow } from '@/hooks';
import { gpsQuality, QUALITY_LABEL } from '@/lib/gps/quality';
import { enableGps } from '@/lib/session/recorder';
import { useSession } from '@/lib/session/store';
import { requestCompass } from '@/hooks';

export const GPS_ERROR_TEXT = {
  denied: 'Localização bloqueada. Libere nos ajustes do navegador para este site.',
  unavailable: 'O telefone não conseguiu obter a posição. Confira se a localização está ligada.',
  timeout: 'Demorando para achar sinal. Vá para um lugar aberto.',
  unsupported: 'Este navegador não oferece localização.',
} as const;

export function turnOnGps() { void requestCompass(); enableGps(); }

export function GpsPill() {
  const { fix, gpsOn, gpsError } = useSession();
  const now = useNow(3000);
  if (!gpsOn && !fix) {
    return <button className="pill grow" onClick={turnOnGps}><i className="dot" /><span>{gpsError === 'denied' ? 'Localização bloqueada' : 'Ativar GPS'}</span></button>;
  }
  const q = gpsQuality(fix?.accuracy, fix ? now - fix.timestamp : 0);
  return (
    <div className="pill grow" role="status">
      <i className={`dot ${q}`} />
      <span>{!fix ? 'Procurando sinal de GPS' : q === 'none' ? 'Sinal de GPS perdido' : `${QUALITY_LABEL[q]}, ±${Math.round(fix.accuracy)} m`}</span>
    </div>
  );
}
