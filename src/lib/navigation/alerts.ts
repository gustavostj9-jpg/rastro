let audio: AudioContext | null = null;

/** Precisa ser chamado num toque da pessoa: navegadores bloqueiam som iniciado sozinho. */
export function armAlerts(sound: boolean) {
  try {
    if (sound) { audio ??= new AudioContext(); void audio.resume(); }
    if ('Notification' in window && Notification.permission === 'default') void Notification.requestPermission();
  } catch { /* sem som ou notificação, restam vibração e aviso na tela */ }
}

function beep() {
  if (!audio || audio.state !== 'running') return;
  for (const [at, hz] of [[0, 880], [0.22, 660], [0.44, 880]] as const) {
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.frequency.value = hz;
    gain.gain.value = 0.35;
    osc.connect(gain).connect(audio.destination);
    osc.start(audio.currentTime + at);
    osc.stop(audio.currentTime + at + 0.16);
  }
}

export async function raiseAlert(title: string, body: string, sound: boolean) {
  try { navigator.vibrate?.([300, 120, 300, 120, 500]); } catch { /* iPhone não vibra pela web */ }
  if (sound) beep();
  try {
    if ('Notification' in window && Notification.permission === 'granted') {
      const reg = await navigator.serviceWorker?.getRegistration();
      // A mesma tag substitui o aviso anterior em vez de empilhar.
      await reg?.showNotification(title, { body, tag: 'rastro-rota', icon: '/icons/icon-192.png', badge: '/icons/badge-96.png' });
    }
  } catch { /* idem */ }
}
