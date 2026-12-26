/** Regras de servidor contra um PostgreSQL real: contas, limites, fotos, denúncias e isolamento entre pessoas. */
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import sharp from 'sharp';
import pg from 'pg';

const DB = process.env.TEST_DATABASE_URL || 'postgres://rastro:teste@localhost/rastro', PORT = 3120, B = `http://localhost:${PORT}`;
const db = new pg.Client({ connectionString: DB }); await db.connect(); await db.query('delete from "user"; delete from "rateLimit"');
const srv = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], { env: { ...process.env, DATABASE_URL: DB, SITE_URL: B, ENABLE_OSM: 'false', ADMIN_EMAILS: 'admin@example.com' }, stdio: ['ignore', 'ignore', 'inherit'] });
for (let i = 0; i < 60; i++) { try { if ((await fetch(`${B}/api/status`)).ok) break; } catch { /* subindo */ } await new Promise((r) => setTimeout(r, 200)); }
let bad = 0; const check = (n, ok, x = '') => { if (!ok) bad++; console.log(`${ok ? '✓' : '✗'} ${n}${ok ? '' : `  [${x}]`}`); };
let ip = 1;
const person = async (email, name = 'Pessoa Teste') => {
  const r = await fetch(`${B}/api/auth/sign-up/email`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B, 'X-Forwarded-For': `10.0.0.${ip++}` }, body: JSON.stringify({ email, name, password: 'senha-de-teste-9' }) });
  if (!r.ok) throw new Error(`${r.status} ${await r.text()}`);
  const Cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return (path, o = {}) => fetch(B + path, { ...o, headers: { Cookie, Origin: B, ...(typeof o.body === 'string' ? { 'Content-Type': 'application/json' } : {}) } });
};
const T = 'osm:relation:123';
const report = (o = {}, photos = []) => { const f = new FormData(); f.set('report', JSON.stringify({ id: randomUUID(), trailId: T, kind: 'mud', note: 'oi', lat: null, lon: null, createdAt: Date.now(), ...o })); photos.forEach((p) => f.append('photo', new Blob([p]), 'x.jpg')); return { method: 'POST', body: f }; };
const list = async (who = (p) => fetch(B + p)) => (await (await who(`/api/reports?trailId=${T}`)).json()).reports;
try {
  const ana = await person('ana@example.com', 'Ana Maria Silva'), bia = await person('bia@example.com'), admin = await person('admin@example.com');
  check('sem conta não publica', (await fetch(`${B}/api/reports`, report())).status === 401);
  check('sem conta não lê caminhadas', (await fetch(`${B}/api/account/activities`)).status === 401);

  const jpeg = await sharp({ create: { width: 3000, height: 2000, channels: 3, background: '#345' } }).withExif({ IFD0: { Make: 'CameraSecreta' }, IFD3: { GPSLatitude: '42/1 36/1 0/1' } }).jpeg().toBuffer();
  check('(a foto de teste tem mesmo EXIF)', jpeg.includes('CameraSecreta'));
  const id = randomUUID();
  check('publica com foto', (await ana('/api/reports', report({ id }, [jpeg]))).status === 201);
  check('reenviar o mesmo aviso não duplica', (await ana('/api/reports', report({ id }, [jpeg]))).status === 201 && (await list()).length === 1);
  const [r] = await list();
  check('mostra só nome curto, sem e-mail', r.author === 'Ana S.' && !JSON.stringify(r).includes('example.com'), JSON.stringify(r));
  const img = Buffer.from(await (await fetch(`${B}/api/photos/${r.photos[0]}`)).arrayBuffer()); const meta = await sharp(img).metadata();
  check('foto publicada perdeu EXIF e foi reduzida', !img.includes('CameraSecreta') && !meta.exif && meta.width === 1280, JSON.stringify(meta.width));
  check('arquivo que não é foto é recusado', (await ana('/api/reports', report({}, [Buffer.from('<svg onload=alert(1)>')]))).status === 415);
  check('SVG é recusado', (await ana('/api/reports', report({}, [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>')]))).status === 415);
  check('trilha inválida é recusada', (await ana('/api/reports', report({ trailId: "x'; drop table" }))).status === 400);
  check('4 fotos é demais', (await ana('/api/reports', report({}, [jpeg, jpeg, jpeg, jpeg]))).status === 413);

  check('outra pessoa não apaga', (await bia(`/api/reports/${id}`, { method: 'DELETE' })).status === 404);
  await ana(`/api/reports/${id}`, { method: 'POST', body: '{"vote":"confirm"}' }); await bia(`/api/reports/${id}`, { method: 'POST', body: '{"vote":"confirm"}' }); await bia(`/api/reports/${id}`, { method: 'POST', body: '{"vote":"confirm"}' });
  check('confirmação: uma por pessoa, e não a própria', (await list())[0].confirmations === 1);
  for (const n of [1, 2]) await (await person(`f${n}@example.com`))(`/api/reports/${id}`, { method: 'POST', body: '{"vote":"flag"}' });
  check('duas denúncias ainda não escondem', (await list()).length === 1);
  await bia(`/api/reports/${id}`, { method: 'POST', body: '{"vote":"flag"}' });
  check('três denúncias escondem aviso e foto', (await list()).length === 0 && (await fetch(`${B}/api/photos/${r.photos[0]}`)).status === 404);
  const id2 = randomUUID(); await ana('/api/reports', report({ id: id2 }));
  check('administrador apaga', (await admin(`/api/reports/${id2}`, { method: 'DELETE' })).status === 200);

  const many = await Promise.all(Array.from({ length: 14 }, () => bia('/api/reports', report())));
  check('limite de 10 por dia vale mesmo em paralelo', many.filter((x) => x.status === 201).length === 10, many.map((x) => x.status).join());

  const act = { id: 'atividade-1', trailId: null, name: 'x', status: 'finished', startedAt: 1, endedAt: 2, distanceM: 1, gainM: 0, lossM: 0, pointCount: 1, pausedMs: 0 };
  const pt = { activityId: 'atividade-1', seq: 0, lat: 42, lon: 2, accuracy: 5, altitude: null, speed: null, heading: null, timestamp: 1 };
  for (let i = 0; i < 2; i++) await ana('/api/sync', { method: 'POST', body: JSON.stringify({ activities: [{ activity: act, points: [pt] }], markers: [] }) });
  check('caminhada copiada uma vez só', (await (await ana('/api/account/activities/atividade-1')).json()).points.length === 1);
  check('ninguém vê caminhada alheia', (await (await bia('/api/account/activities/atividade-1')).json()).points.length === 0 && (await (await bia('/api/account/activities')).json()).activities.length === 0);

  const pref = (c, tolerance) => ({ method: 'PUT', body: JSON.stringify({ changedAt: c, data: { theme: 'auto', tolerance, soundAlerts: true, weatherAlerts: true, pace: 1, taste: { difficulty: [], shape: [], maxDistanceKm: null, maxGainM: null } } }) });
  await ana('/api/account/preferences', pref(200, 25)); await ana('/api/account/preferences', pref(100, 100));
  check('preferência antiga não apaga a nova', (await (await ana('/api/account/preferences')).json()).preferences.data.tolerance === 25);

  check('apagar conta exige senha certa', !(await ana('/api/auth/delete-user', { method: 'POST', body: '{"password":"errada-errada"}' })).ok);
  check('apaga a conta', (await ana('/api/auth/delete-user', { method: 'POST', body: '{"password":"senha-de-teste-9"}' })).ok);
  const left = await db.query(`select (select count(*) from activity)::int a, (select count(*) from activity_chunk)::int c, (select count(*) from trail_report r where r.id = $1)::int r, (select count(*) from report_photo)::int p, (select count(*) from user_preferences)::int u`, [id]);
  check('e tudo que era dela', Object.values(left.rows[0]).every((n) => n === 0), JSON.stringify(left.rows[0]));

  const tries = []; for (let i = 0; i < 10; i++) tries.push((await fetch(`${B}/api/auth/sign-in/email`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: B, 'X-Forwarded-For': '10.9.9.9' }, body: '{"email":"bia@example.com","password":"chute-chute-1"}' })).status);
  check('tentativas de senha são limitadas', tries.includes(429), tries.join());
  check('outro site não usa o login', (await fetch(`${B}/api/auth/sign-in/email`, { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: 'https://malicioso.example', Cookie: 'a=b', 'X-Forwarded-For': '10.8.8.8' }, body: '{"email":"bia@example.com","password":"senha-de-teste-9"}' })).status === 403);
} catch (e) { bad++; console.error(e); } finally { srv.kill('SIGKILL'); await db.query('delete from "user"; delete from "rateLimit"'); await db.end(); }
console.log(bad ? `\n${bad} falha(s)` : '\ntudo certo'); process.exit(bad ? 1 : 0);
