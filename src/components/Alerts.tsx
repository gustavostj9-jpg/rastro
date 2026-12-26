'use client';
import { useOnline } from '@/hooks';
import type { Screen } from '@/lib/screens';
import { applyUpdateNow, usePwa } from '@/lib/pwa/register';
import { useSession } from '@/lib/session/store';
import { useSync } from '@/lib/sync/engine';
import { useUi } from './ui-store';
import { WifiOff } from 'lucide-react';
import { Note } from './ui';

/** Avisos que valem em qualquer tela, do mais grave ao menos grave. No máximo dois por vez. */
export function Alerts({ screen }: { screen: Screen }) {
  const { storageError, lockedByOtherTab, activity } = useSession();
  const update = usePwa((s) => s.updateWaiting);
  const closed = useSync((s) => s.closed);
  const toast = useUi((s) => s.toast);
  const mapFailed = useUi((s) => s.mapFailed);
  const online = useOnline();
  const list = [
    storageError && <Note key="st" tone="danger" title="Falha ao salvar">{storageError}</Note>,
    lockedByOtherTab && <Note key="lk" tone="danger" title="Aberto em outra aba">Outra aba está gravando esta trilha. Volte para ela ou feche-a e recarregue esta página.</Note>,
    mapFailed && ['', 'mapa', 'trilha', 'minha-trilha'].includes(screen) && <Note key="mp" title="O mapa não abre neste navegador">Falta aceleração gráfica (WebGL2). GPS, volta ao início e emergência continuam funcionando. Atualize o navegador ou tente outro.</Note>,
    closed.length > 0 && screen === 'offline' && <Note key="c" tone="danger" title="Trilha fechada">{closed.join(', ')}. A informação veio na última sincronização.</Note>,
    // Nunca oferecer recarregar durante uma atividade.
    update && !activity && <Note key="u" title="Nova versão disponível" action={<button className="link" onClick={applyUpdateNow}>Atualizar</button>} />,
    !online && screen === '' && <Note key="o" tone="plain" icon={<WifiOff size={22} aria-hidden />}>Sem internet. A lista pode estar incompleta; o que você baixou continua disponível.</Note>,
  ].filter(Boolean).slice(0, 2);
  return <>{list.length > 0 && <div className="alert-bar">{list}</div>}<div role="status">{toast && <div className="toast">{toast}</div>}</div></>;
}
