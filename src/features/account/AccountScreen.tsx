'use client';
import { useState, type FormEvent } from 'react';
import type { Difficulty, RouteShape } from '@/types';
import { ProfileTabs } from '@/components/ProfileTabs';
import { Note, Options } from '@/components/ui';
import { toast } from '@/components/ui-store';
import { useOnline } from '@/hooks';
import { deleteAccount, restoreFromCloud, setCloudBackup, signIn, signInWithGoogle, signOut, signUp, syncPreferences, useAccount } from '@/lib/account/store';
import { DIFFICULTY_LABEL, SHAPE_LABEL } from '@/lib/geo/format';
import { setPreferences } from '@/lib/session/recorder';
import { useSession } from '@/lib/session/store';
import { syncNow } from '@/lib/sync/engine';

const message = (e: unknown) => (e instanceof Error ? e.message : 'Não foi possível concluir.');

export function AccountScreen() {
  const { server, user } = useAccount();
  return (
    <div className="page">
      <h1>Conta</h1>
      <ProfileTabs current="conta" />
      {user ? <Signed /> : server?.accounts ? <SignForm google={server.google} /> : (
        <div className="block"><h2>{server ? 'Contas ainda não estão ligadas' : 'Sem conexão com o servidor'}</h2><p>{server ? 'Suas preferências e caminhadas ficam guardadas neste aparelho.' : 'Entre na conta quando houver internet. Tudo no app funciona sem ela.'}</p></div>
      )}
      <Taste />
    </div>
  );
}

function Taste() {
  const { taste, pace } = useSession((s) => s.prefs);
  const set = (p: Partial<typeof taste>) => { setPreferences({ taste: { ...taste, ...p } }); void syncPreferences().catch(() => undefined); };
  const toggle = <T,>(l: T[], v: T) => (l.includes(v) ? l.filter((x) => x !== v) : [...l, v]);
  return (
    <div className="block">
      <h2>Trilhas do seu jeito</h2>
      <p className="muted">As que combinam aparecem primeiro. Nenhuma é escondida.</p>
      <Options legend="Dificuldade" value={taste.difficulty} options={(['easy', 'moderate', 'hard', 'expert'] as const).map((d) => [d, DIFFICULTY_LABEL[d]] as const)} onChange={(d: Difficulty) => set({ difficulty: toggle(taste.difficulty, d) })} />
      <Options legend="Formato" value={taste.shape} options={(['loop', 'out_and_back', 'one_way', 'branched'] as const).map((d) => [d, SHAPE_LABEL[d]] as const)} onChange={(d: RouteShape) => set({ shape: toggle(taste.shape, d) })} />
      <Options legend="Distância máxima" value={[taste.maxDistanceKm ?? 0]} options={[[0, 'Qualquer'], [6, '6 km'], [12, '12 km'], [20, '20 km']]} onChange={(v) => set({ maxDistanceKm: v || null })} />
      <Options legend="Subida máxima" value={[taste.maxGainM ?? 0]} options={[[0, 'Qualquer'], [250, '250 m'], [500, '500 m'], [1000, '1000 m']]} onChange={(v) => set({ maxGainM: v || null })} />
      <Options legend="Seu ritmo" value={[pace]} options={[[0.8, 'Rápido'], [1, 'Médio'], [1.3, 'Tranquilo']]} onChange={(v) => { setPreferences({ pace: v }); void syncPreferences().catch(() => undefined); }} />
      <p className="small muted">O ritmo ajusta a duração estimada e o cálculo do anoitecer.</p>
    </div>
  );
}

function SignForm({ google }: { google: boolean }) {
  const [creating, setCreating] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const submit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    const get = (k: string) => String(f.get(k) ?? '').trim();
    setBusy(true); setError(null);
    try { await (creating ? signUp(get('name'), get('email'), String(f.get('password'))) : signIn(get('email'), String(f.get('password')))); toast(creating ? 'Conta criada' : 'Você entrou'); }
    catch (err) { setError(message(err)); setBusy(false); }
  };
  return (
    <form className="block" onSubmit={(e) => void submit(e)}>
      <h2>{creating ? 'Criar conta' : 'Entrar'}</h2>
      <p>A conta guarda suas preferências, permite copiar as caminhadas para a nuvem e publicar avisos e fotos. O resto do app não precisa dela.</p>
      {creating && <label><b>Nome</b><input type="text" name="name" autoComplete="name" required maxLength={60} /></label>}
      <label><b>E-mail</b><input type="email" name="email" autoComplete="email" required /></label>
      <label><b>Senha</b><input type="password" name="password" autoComplete={creating ? 'new-password' : 'current-password'} required minLength={creating ? 10 : 1} maxLength={128} /></label>
      {creating && <p className="small muted">Pelo menos 10 caracteres. Guarde bem: ainda não há recuperação de senha por e-mail.</p>}
      {error && <Note tone="danger">{error}</Note>}
      <button className="btn" disabled={busy}>{busy ? 'Aguarde' : creating ? 'Criar conta' : 'Entrar'}</button>
      {google && <button type="button" className="btn alt" onClick={() => void signInWithGoogle().catch((e) => setError(message(e)))}>Continuar com Google</button>}
      <button type="button" className="link" onClick={() => { setCreating(!creating); setError(null); }}>{creating ? 'Já tenho conta' : 'Criar uma conta'}</button>
      <Privacy />
    </form>
  );
}

const Privacy = () => (
  <details className="small"><summary><b>O que é guardado</b></summary>
    <p>Nome, e-mail, senha embaralhada e preferências. Caminhadas e pontos marcados só vão para a nuvem se você ligar a cópia, e só você os vê. Avisos e fotos são públicos e mostram seu primeiro nome. Para limitar abusos, o servidor registra o endereço de internet dos acessos à conta. Você pode apagar tudo quando quiser.</p>
  </details>
);

function Signed() {
  const user = useAccount((s) => s.user)!;
  const backup = useSession((s) => s.prefs.cloudBackup);
  const online = useOnline();
  const [busy, setBusy] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [password, setPassword] = useState('');
  const run = async (fn: () => Promise<string | null>) => { setBusy(true); try { const t = await fn(); if (t) toast(t); } catch (e) { toast(message(e)); } setBusy(false); };
  return (
    <>
      <div className="block">
        <h2>{user.name}</h2><p className="muted">{user.email}</p>
        <Options legend="Copiar caminhadas para a nuvem" value={[backup ? 1 : 0]} options={[[1, 'Ligado'], [0, 'Desligado']]} onChange={(v) => void run(async () => { await setCloudBackup(v === 1); if (v === 1) void syncNow(true); return v === 1 ? 'Cópia ligada' : 'Cópia desligada'; })} />
        <p className="small muted">{backup ? 'Caminhadas e pontos marcados são copiados quando há internet. Só você os vê.' : 'Suas caminhadas estão só neste aparelho. Se o perder, elas se vão.'}</p>
        <button className="btn alt" disabled={busy || !online} onClick={() => void run(async () => { const n = await restoreFromCloud(); return n ? `${n} ${n === 1 ? 'item trazido' : 'itens trazidos'} da nuvem` : 'Nada novo na nuvem'; })}>Trazer caminhadas da nuvem</button>
        <button className="btn alt" disabled={busy || !online} onClick={() => void run(async () => { await signOut(); return 'Você saiu. O que está no aparelho continua aqui.'; })}>Sair</button>
        <Privacy />
      </div>
      {removing ? (
        <form className="block" onSubmit={(e) => { e.preventDefault(); void run(async () => { await deleteAccount(password); return 'Conta apagada'; }); }}>
          <h2>Apagar conta</h2>
          <p>Apaga para sempre a conta, as caminhadas na nuvem, seus avisos e fotos. O que está neste aparelho continua aqui.</p>
          <label><b>Confirme a senha</b><input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></label>
          <button className="btn stop" disabled={busy}>Apagar para sempre</button>
          <button type="button" className="btn alt" onClick={() => setRemoving(false)}>Manter conta</button>
        </form>
      ) : <button className="link" onClick={() => setRemoving(true)}>Apagar conta</button>}
    </>
  );
}
