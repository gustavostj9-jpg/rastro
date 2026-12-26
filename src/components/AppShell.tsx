'use client';
import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { Compass, Download, Footprints, LifeBuoy, Map as MapIcon } from 'lucide-react';
import type { Trail } from '@/types';
import { useRoute, go } from '@/lib/router';
import type { Screen } from '@/lib/screens';
import { boot, setPreferences } from '@/lib/session/recorder';
import { useSession } from '@/lib/session/store';
import { startPwa } from '@/lib/pwa/register';
import { startSync } from '@/lib/sync/engine';
import { db } from '@/lib/offline/db';
import { useCompass, useDark } from '@/hooks';
import { ExploreScreen } from '@/features/trails/ExploreScreen';
import { TrailScreen } from '@/features/trails/TrailScreen';
import { loadTrail, useTrails } from '@/features/trails/store';
import { MapScreen } from '@/features/navigation/MapScreen';
import { MyTrailScreen } from '@/features/activities/MyTrailScreen';
import { OfflineScreen } from '@/features/offline/OfflineScreen';
import { SurvivalScreen } from '@/features/survival/SurvivalScreen';
import { ExpeditionScreen } from '@/features/expedition/ExpeditionScreen';
import { AchievementsScreen } from '@/features/achievements/AchievementsScreen';
import { AccountScreen } from '@/features/account/AccountScreen';
import { loadAccount } from '@/lib/account/store';
import { startWeatherWatch } from '@/lib/weather/store';
import { DISCLAIMER, GUIDE, GUIDE_VERSION } from '@/features/survival/content';
import { GNSS_CAVEAT } from '@/lib/gps/quality';
import { Modals } from './Modals';
import { Alerts } from './Alerts';
import { Dialog } from './ui';

const MapCanvas = dynamic(() => import('./MapCanvas').then((m) => m.MapCanvas), { ssr: false, loading: () => <div className="map" /> });

const TABS: [Screen, string, typeof Compass][] = [
  ['', 'Explorar', Compass], ['mapa', 'Mapa', MapIcon], ['minha-trilha', 'Minha Trilha', Footprints],
  ['offline', 'Offline', Download], ['sobrevivencia', 'Sobrevivência', LifeBuoy],
];

export function AppShell() {
  const route = useRoute();
  if (!route) {
    // eslint-disable-next-line @next/next/no-img-element
    return <div className="splash"><img src="/icons/icon-192.png" alt="Rastro" /></div>;
  }
  return <App screen={route.screen} id={route.id} />;
}

function App({ screen, id }: { screen: Screen; id: string | null }) {
  const { booted, activity, trail: activeTrail, prefs } = useSession();
  const dark = useDark();
  useCompass();

  useEffect(() => {
    startPwa();
    void boot().then(() => {
      startSync();
      startWeatherWatch();
      void loadAccount();
      void db().then((d) => d.put('emergency', { id: 'guide', version: GUIDE_VERSION, savedAt: Date.now(), articles: GUIDE })).catch(() => undefined);
    });
  }, []);
  useEffect(() => { document.documentElement.dataset.theme = dark ? 'dark' : 'light'; }, [dark]);

  // A trilha escolhida continua no mapa quando a pessoa troca de aba.
  const [chosen, setChosen] = useState<string | null>(null);
  const wanted = (screen === 'trilha' || screen === 'expedicao') && id ? id : null;
  if (wanted && wanted !== chosen) setChosen(wanted);
  const detail = useTrails((s) => (chosen ? s.details[chosen] ?? null : null));
  useEffect(() => { if (chosen) void loadTrail(chosen); }, [chosen]);

  const live = !!activity;
  const onMap: Trail | null = screen === 'minha-trilha' || (screen === 'mapa' && live) ? activeTrail : detail;
  const tab: Screen = screen === 'trilha' || screen === 'expedicao' ? '' : screen === 'conquistas' || screen === 'conta' ? 'minha-trilha' : screen;

  return (
    <div className="app">
      <MapCanvas screen={screen} trail={onMap} />
      {screen === '' && <ExploreScreen />}
      {screen === 'trilha' && <TrailScreen trail={detail} id={id} />}
      {screen === 'mapa' && <MapScreen />}
      {screen === 'minha-trilha' && <MyTrailScreen />}
      {screen === 'conquistas' && <AchievementsScreen />}
      {screen === 'conta' && <AccountScreen />}
      {screen === 'offline' && <OfflineScreen />}
      {screen === 'sobrevivencia' && <SurvivalScreen article={id} />}
      {screen === 'expedicao' && <ExpeditionScreen trail={detail} id={id} />}
      <Alerts screen={screen} />
      <nav className="nav" aria-label="Principal">
        {TABS.map(([s, label, Icon]) => (
          <button key={s} onClick={() => go(s)} aria-current={tab === s ? 'page' : undefined} className={s === 'minha-trilha' && live ? 'live' : ''}>
            <Icon size={25} aria-hidden />{label}
          </button>
        ))}
      </nav>
      <Modals />
      {booted && !prefs.disclaimerAcceptedAt && (
        <Dialog title="Antes de sair">
          <p>{DISCLAIMER}</p>
          <p>{GNSS_CAVEAT}</p>
          <p><b>Durante a trilha, mantenha o app aberto e a tela ligada.</b> Com a tela apagada ou em outro app, o telefone interrompe o GPS e o trajeto fica com falhas.</p>
          <button className="btn" onClick={() => setPreferences({ disclaimerAcceptedAt: Date.now() })}>Entendi</button>
        </Dialog>
      )}
    </div>
  );
}
