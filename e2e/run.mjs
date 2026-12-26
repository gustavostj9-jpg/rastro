/**
 * Jornada completa em Chromium real: baixa, derruba o servidor, caminha, recarrega, sai da rota e volta.
 * Antes: NEXT_PUBLIC_TILE_URL='http://localhost:4010/tiles/{z}/{x}/{y}.png' NEXT_PUBLIC_TILE_SOURCE_ID=teste npm run build
 */
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import sharp from 'sharp';
import { startMocks, state } from './mock-sources.mjs';

const PORT = 3100, BASE = `http://localhost:${PORT}`;
const DB = process.env.TEST_DATABASE_URL || 'postgres://rastro:teste@localhost/rastro';
const OUT = new URL('./output/', import.meta.url).pathname;
await mkdir(OUT, { recursive: true });
let failures = 0;
const check = (name, ok, extra = '') => { if (!ok) failures++; console.log(`${ok ? '✓' : '✗'} ${name}${extra ? `  [${extra}]` : ''}`); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let next;
async function startServer() {
  next = spawn('node', ['node_modules/next/dist/bin/next', 'start', '-p', String(PORT)], {
    env: { ...process.env, OVERPASS_URLS: 'http://localhost:4010/overpass', ENABLE_IGN_ELEVATION: 'false', ENABLE_DEMO_TRAILS: 'true', RANDO66_API: 'http://localhost:4010/geotrek', DATABASE_URL: DB, SITE_URL: BASE }, stdio: 'ignore',
  });
  for (let i = 0; i < 60; i++) { try { if ((await fetch(BASE)).ok) return; } catch { /* subindo */ } await sleep(250); }
  throw new Error('servidor não subiu');
}
const stopServer = () => new Promise((r) => { next.once('exit', r); next.kill('SIGKILL'); });

const mocks = await startMocks();
await startServer();
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, channel: process.env.CHROMIUM ? undefined : 'chrome', args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
const opts = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, locale: 'pt-BR', timezoneId: 'Europe/Paris' };
const PHOTO = `${OUT}foto-teste.jpg`;
await sharp({ create: { width: 2400, height: 1600, channels: 3, background: '#5b7a4a' } }).withExif({ IFD0: { Make: 'CameraSecreta' }, IFD3: { GPSLatitude: '42/1 36/1 0/1' } }).jpeg().toFile(PHOTO);
const START = await (async () => (await (await fetch(`${BASE}/api/trails/demo%3Abosque-modelo`)).json()).trail)();
const line = START.geometry.coordinates[0];
const errors = [];

try {
  const ctx = await browser.newContext({ ...opts, permissions: ['geolocation'], geolocation: { latitude: line[0][1], longitude: line[0][0], accuracy: 8 } });
  const page = await ctx.newPage();
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error' && !/net::|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  const at = (lon, lat, accuracy = 8) => ctx.setGeolocation({ latitude: lat, longitude: lon, accuracy });
  // Previsão com trovoada daqui a 2 h: precisa aparecer na trilha, na checagem e durante a caminhada.
  const hour0 = Math.floor(Date.now() / 3600_000) * 3600;
  let stormAt = 99;
  await ctx.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: { hourly: {
    time: Array.from({ length: 30 }, (_, i) => hour0 + i * 3600), temperature_2m: Array(30).fill(12), precipitation: Array(30).fill(0).map((_, i) => (i === stormAt ? 9 : 0)),
    weather_code: Array(30).fill(1).map((_, i) => (i === stormAt ? 95 : 1)), wind_speed_10m: Array(30).fill(12), wind_gusts_10m: Array(30).fill(20) } }, headers: { 'Access-Control-Allow-Origin': '*' } }));
  const shot = (n) => page.screenshot({ path: `${OUT}${n}.png` });
  const sees = (t, ms = 8000) => page.getByText(t).first().waitFor({ timeout: ms }).then(() => true, () => false);
  const tap = (name, exact = false) => page.getByRole('button', { name, exact }).first().click();

  // ---- Primeira abertura ----
  await page.goto(BASE);
  check('aviso de uso aparece na primeira abertura', await sees('Este aplicativo é uma ferramenta auxiliar de navegação'));
  await shot('00-aviso');
  await tap('Entendi');
  check('GPS real acha trilhas próximas', await sees('Bosque Modelo'));
  check('trilha oficial do Departamento na lista', await sees('Au fil du chemin rural') && await sees('Oficial'));
  check('trilha do OpenStreetMap na mesma lista', await sees('Boucle de test OSM'));
  await sleep(1500); await shot('01-explorar');
  await tap('Filtros'); await sleep(200); await shot('02-filtros');
  await tap('até 5 km', true); await tap('Ver trilhas');
  check('filtro de distância funciona', !(await page.getByRole('heading', { name: 'Crista Inventada' }).isVisible()));
  await tap(/^Filtros/); await tap('Limpar', true); await tap('Ver trilhas');

  // ---- Conta, preferências e aviso com foto ----
  const email = `teste${Date.now()}@example.com`;
  await tap(/Au fil du chemin rural/); await tap('Entre para avisar ou enviar foto');
  await page.getByLabel('Nome').fill('Marta Souza Lima'); await page.getByLabel('E-mail').fill(email); await page.getByLabel('Senha').fill('trilha-segura-1'); await shot('30-conta');
  await page.locator('form').getByRole('button', { name: 'Criar conta' }).click();
  check('cria conta', await sees(email));
  await tap('Ligado', true); check('liga a cópia na nuvem', await sees('são copiados quando há internet'));
  await page.getByRole('group', { name: 'Dificuldade' }).getByRole('button', { name: 'Fácil', exact: true }).click(); await sleep(300); await shot('31-conta-dentro');
  await page.locator('.nav button').first().click();
  check('preferência destaca trilhas', await sees('Combina com você'));
  await tap(/Au fil du chemin rural/); check('dicas para a trilha', await sees('Dicas para esta trilha')); check('previsão aparece', await sees('Open-Meteo'));
  await page.evaluate(() => document.querySelector('.hours')?.scrollIntoView({ block: 'center' })); await shot('32-tempo');
  check('risco de incêndio oficial com link', (await page.locator('a[href*="risque-prevention-incendie"]').count()) === 1);
  await tap('Avisar ou enviar foto'); await tap('Árvore caída'); await page.locator('textarea').fill('Tronco atravessado depois da ponte');
  await page.locator('input[type=file]').setInputFiles(PHOTO); await page.locator('.dialog .photos img').first().waitFor(); await shot('33-aviso');
  await tap('Publicar aviso');
  check('aviso publicado com foto', await page.locator('.photos img[src^="/api/photos/"]').first().waitFor({ timeout: 15000 }).then(() => true, () => false) && await sees(/Marta L\./));
  await page.locator('.photos').first().scrollIntoViewIfNeeded(); await sleep(400); await shot('34-avisos');
  await page.locator('.nav button').first().click();
  stormAt = 1;

  // ---- Checklist sem mapa ----
  await tap(/Bosque Modelo/); await sleep(1200); await shot('03-trilha');
  check('trovoada prevista vira aviso', await sees(/Trovoada prevista às/));
  await tap('Preparar saída');
  await page.waitForFunction(() => navigator.serviceWorker.ready.then(() => true));
  check('sem mapa baixado, não fica pronto', await sees('Ainda não está pronto') && await sees('Não baixado'));
  check('botão de iniciar bloqueado', await page.getByRole('button', { name: 'Iniciar trilha' }).isDisabled());
  await shot('04-expedicao-falta');
  await page.locator('button', { hasText: 'Baixar para offline' }).click();
  check('download termina e a checagem passa', await sees('Pronto para teste', 60000), `${state.tiles} quadrados pedidos`);
  await page.evaluate(() => document.querySelector('.page').scrollTo(0, 0)); await sleep(300); await shot('05-expedicao-pronto');

  // ---- Servidor desligado de verdade ----
  await tap('Iniciar trilha');
  await sees('Voltar ao início');
  await stopServer(); mocks.close(); mocks.closeAllConnections();
  await ctx.setOffline(true);
  const walk = async (from, to) => { for (let i = from; i !== to; i += Math.sign(to - from)) {
    // Passos curtos: rápido demais, o filtro de saltos do gravador recusa os pontos (e com razão).
    const [a, b] = [line[Math.max(0, i - Math.sign(to - from))], line[i]];
    for (const t of [0.5, 1]) { await at(a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])); await sleep(330); }
  } };
  await walk(1, 24);
  const read = () => page.evaluate(async () => {
    const d = await new Promise((r) => { const q = indexedDB.open('rastro'); q.onsuccess = () => r(q.result); });
    const all = (s) => new Promise((r) => { const q = d.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); });
    const out = { act: (await all('activities')).at(-1), pts: await all('activityPoints'), queue: (await all('syncQueue')).length, regions: (await all('regions')).length };
    d.close();
    return out;
  });
  let db = await read();
  check('registra offline, direto no aparelho', db.pts.length >= 20, `${db.pts.length} pontos, ${Math.round(db.act.distanceM)} m`);
  await sleep(700); await shot('06-minha-trilha');
  await tap('Mais dados'); await sleep(400); await shot('07-todos-os-dados');
  check('mostra coordenadas, precisão e estimativa de volta', await sees('Coordenadas') && await sees('±8 m') && await sees('Volta ao início, se sair agora'));
  await tap('Menos dados');

  // ---- Aviso escrito sem rede ----
  check('perigo do tempo aparece durante a caminhada, sem rede', await sees(/Trovoada prevista às|Vai anoitecer|escuro/));

  // ---- Troca de telas offline ----
  let reloaded = false; page.on('framenavigated', () => { reloaded = true; });
  for (const [tab, text] of [['Offline', 'Mapas no aparelho'], ['Sobrevivência', 'Hemorragias'], ['Mapa', 'GPS bom'], ['Explorar', 'Sem internet'], ['Minha Trilha', 'Voltar ao início']]) {
    await page.locator('.nav button', { hasText: tab }).last().click();
    if (tab === 'Mapa') { await page.locator('.nav button').nth(1).click(); }
    check(`offline: abre ${tab}`, await sees(text, 4000));
    if (tab === 'Offline') {
      await shot('08-offline');
      check('região em uso não pode ser apagada', await page.getByRole('button', { name: 'Apagar' }).first().isDisabled());
    }
    if (tab === 'Sobrevivência') { await shot('09-sobrevivencia'); await tap(/Hemorragias/); await sees('Aperte forte'); await shot('10-artigo'); }
    if (tab === 'Mapa') { await sleep(600); await shot('11-mapa'); }
  }
  void reloaded;

  // ---- App fechado no meio da trilha ----
  await page.reload();
  check('reabre sem internet e sem servidor', await sees('Voltar ao início', 10000));
  check('atividade recuperada', await sees('Atividade recuperada'));
  await walk(24, 30);
  const after = await read();
  check('continua a mesma atividade, sem perder pontos', after.act.id === db.act.id && after.pts.length > db.pts.length, `${after.pts.length} pontos`);
  const seqs = after.pts.map((p) => p.seq).sort((a, b) => a - b);
  check('sequência dos pontos íntegra', seqs.every((s, i) => s === i));

  // ---- Marcar ponto ----
  await tap('Marcar', true); await tap('Fonte de água'); await page.locator('textarea').fill('Vazão fraca'); await shot('12-marcar'); await tap('Salvar ponto');
  check('ponto pessoal salvo offline', await sees('ponto salvo no aparelho'));

  // ---- Saída da rota ----
  const p = line[30];
  for (const m of [40, 80, 120, 124]) { await at(p[0] + m / 82000 * Math.sign(p[0] - 2.421), p[1] + m / 111000 * Math.sign(p[1] - 42.602)); await sleep(900); }
  check('alerta de saída da rota com direção', await sees('Fora da trilha') && await sees(/Volte para/));
  await shot('13-fora-da-rota');
  for (const m of [80, 40, 0]) { await at(p[0] + m / 82000 * Math.sign(p[0] - 2.421), p[1] + m / 111000 * Math.sign(p[1] - 42.602)); await sleep(900); }
  await sleep(400);
  check('alerta some ao voltar', !(await page.getByText('Fora da trilha').isVisible()));

  // ---- GPS ruim ----
  await at(p[0], p[1], 70); check('avisa GPS impreciso', await sees('GPS impreciso: ±70 m')); await shot('14-gps-ruim');
  await at(p[0], p[1], 8); await sleep(500);

  // ---- Voltar ao início ----
  await tap('Voltar ao início'); await sleep(300); await shot('15-voltar-opcoes');
  await tap('Seguir caminho percorrido');
  check('guia de volta ativo offline', await sees(/^Siga para/));
  const left = () => page.locator('.guide').innerText().then((t) => t.replace(/\s+/g, ' '), () => '');
  const first = await left();
  await walk(29, 15); await sleep(300); await shot('16-voltando');
  await page.reload(); await sees(/^Siga para/, 10000);
  check('a volta guiada sobrevive a fechar o app', (await left()).includes('até o início'), `${first} → ${await left()}`);
  await walk(14, -1); await sleep(600);
  check('reconhece a chegada ao início', await sees('Você voltou ao início')); await shot('17-chegou');
  await tap('Emergência'); await sleep(300); await shot('18-emergencia');
  check('emergência mostra 112, 15 e 18 e as coordenadas', (await page.locator('a[href="tel:112"], a[href="tel:15"], a[href="tel:18"]').count()) === 3 && await sees(/Sua posição agora/));
  await tap('Fechar');

  // ---- Finalizar e sincronizar quando a rede volta ----
  await tap('Finalizar', true); await page.locator('.dialog').getByRole('button', { name: 'Finalizar' }).click();
  check('caminhada fica na lista', await sees('só neste aparelho')); await sleep(300); await shot('19-historico');
  db = await read(); check('envio fica na fila enquanto offline', db.queue === 2, `${db.queue} itens`);
  await startMocks(); await startServer(); await ctx.setOffline(false);
  let synced = false;
  for (let i = 0; i < 40 && !synced; i++) { await sleep(300); db = await read(); synced = db.queue === 0 && !!db.act.syncedAt; }
  check('sincroniza sozinho quando a internet volta', synced);
  await page.locator('.nav button', { hasText: 'Offline' }).click();
  check('mostra data da última atualização', await sees(/Dados atualizados em \d\d\/\d\d\/\d{4} às \d\d:\d\d/));

  // ---- Fonte externa fora do ar ----
  state.overpassDown = true;
  await page.locator('.nav button').first().click(); await sleep(300);
  const api = await (await fetch(`${BASE}/api/trails/nearby?lat=42.61&lon=2.43&radius=15000`)).json();
  check('fonte externa caída não derruba a busca', api.trails.length > 0 && api.sources.some((s) => !s.ok));

  // ---- Aviso escrito sem rede ----
  await tap(/Au fil du chemin rural/); await sees('Avisar ou enviar foto'); await sleep(500); await ctx.setOffline(true);
  await tap('Avisar ou enviar foto'); await tap('Fonte seca'); await page.locator('input[type=file]').setInputFiles(PHOTO); await page.locator('.dialog .photos img').first().waitFor();
  await tap('Publicar aviso'); check('aviso sem rede fica guardado', await sees('aguardando envio'));
  await ctx.setOffline(false);
  check('e é publicado quando a rede volta', await page.getByText('aguardando envio').waitFor({ state: 'detached', timeout: 20000 }).then(() => true, () => false) && await page.locator('li', { hasText: 'Fonte seca' }).first().waitFor({ timeout: 8000 }).then(() => true, () => false));

  // ---- Conquistas ----
  await page.goto(`${BASE}/conquistas`);
  check('trilha fictícia não vale conquista', await sees('Para começar'));
  await page.evaluate(() => new Promise((ok, no) => { const r = indexedDB.open('rastro'); r.onerror = no; r.onsuccess = () => {
    const tx = r.result.transaction('activities', 'readwrite'), s = tx.objectStore('activities');
    s.getAll().onsuccess = (e) => { const a = e.target.result[0]; [[12400, 640, 40], [21300, 1120, 20], [8200, 310, 3]].forEach(([distanceM, gainM, d], i) => { const t = Date.now() - d * 864e5; s.put({ ...a, id: `extra-${i}`, name: ['Refuge des Cortalets', 'Pic du Canigó', 'Gorges de la Carança'][i], trailId: `osm:relation:${i}`, trailMeta: { ...a.trailMeta, sourceKind: 'community' }, distanceM, gainM, maxAltitudeM: [2150, 2784, 900][i], trailCompleted: true, checklistReady: true, startedAt: t, endedAt: t + 5 * 36e5, pausedMs: 0 }); }); };
    tx.oncomplete = () => { r.result.close(); ok(); }; tx.onerror = no; }; }));
  await page.reload();
  check('recordes e conquistas', await sees('Maior distância') && await sees('Conquistadas') && await sees('20 km de uma vez')); await sleep(300); await page.screenshot({ path: `${OUT}35-conquistas.png`, fullPage: true });
  await page.goto(BASE);

  // ---- Tema escuro e computador ----
  await tap('Ajustes'); await tap('Escura', true); await tap('Fechar'); await sleep(900); await shot('20-escuro');
  await page.locator('.nav button', { hasText: 'Sobrevivência' }).click(); await sleep(200); await shot('21-escuro-guia');
  await page.goto(`${BASE}/conquistas`); await sees('Conquistadas'); await shot('36-escuro-conquistas');
  await page.goto(BASE); await tap(/Au fil du chemin rural/); await sees('Fonte seca'); await page.locator('.photos').first().scrollIntoViewIfNeeded(); await sleep(400); await shot('37-escuro-avisos');
  // ---- Aparelho novo: traz tudo da nuvem ----
  const other = await browser.newContext(opts); const o = await other.newPage();
  await o.goto(`${BASE}/conta`); await o.getByRole('button', { name: 'Entendi' }).click(); await o.getByRole('button', { name: 'Já tenho conta' }).click();
  // mexe nas preferências antes de entrar: as da conta devem valer
  await o.getByRole('group', { name: 'Dificuldade' }).getByRole('button', { name: 'Difícil', exact: true }).click();
  await o.getByLabel('E-mail').fill(email); await o.getByLabel('Senha').fill('senha-errada-1'); await o.locator('form').getByRole('button', { name: 'Entrar' }).click();
  check('senha errada é recusada', await o.getByText('E-mail ou senha incorretos').waitFor({ timeout: 8000 }).then(() => true, () => false));
  await o.getByLabel('Senha').fill('trilha-segura-1'); await o.locator('form').getByRole('button', { name: 'Entrar' }).click(); await o.getByText(email).waitFor();
  check('preferências vêm com a conta', await o.getByRole('group', { name: 'Dificuldade' }).locator('button[aria-pressed="true"]', { hasText: 'Fácil' }).waitFor({ timeout: 6000 }).then(() => true, () => false));
  await o.getByRole('button', { name: 'Trazer caminhadas da nuvem' }).click(); await o.getByText(/trazidos? da nuvem/).waitFor({ timeout: 10000 });
  await o.getByRole('button', { name: 'Caminhadas', exact: true }).click();
  check('caminhada restaurada em outro aparelho', await o.getByRole('heading', { name: 'Bosque Modelo' }).waitFor({ timeout: 6000 }).then(() => true, () => false));
  await other.close();
  await ctx.close();

  const desk = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'pt-BR' });
  const dp = await desk.newPage(); await dp.goto(BASE); await dp.getByRole('button', { name: 'Entendi' }).click(); await sleep(3000); await dp.screenshot({ path: `${OUT}22-desktop.png` });
  await desk.close();

  // ---- Permissão negada ----
  const denied = await browser.newContext(opts);
  const q = await denied.newPage(); await q.goto(BASE); await q.getByRole('button', { name: 'Entendi' }).click();
  await q.getByRole('button', { name: 'Usar minha localização' }).last().click();
  check('localização negada: explica e continua utilizável', await q.getByText('Localização bloqueada. Libere').waitFor({ timeout: 6000 }).then(() => true, () => false) && await q.getByText('Volta do Mirante Fictício').isVisible());
  await q.screenshot({ path: `${OUT}23-gps-negado.png` });
  await denied.close();
  // ---- Aparelho sem WebGL ----
  const noGl = await chromium.launch({ executablePath: process.env.CHROMIUM || undefined, channel: process.env.CHROMIUM ? undefined : 'chrome', args: ['--disable-gpu', '--disable-3d-apis'] });
  const w = await (await noGl.newContext({ ...opts, permissions: ['geolocation'], geolocation: { latitude: line[0][1], longitude: line[0][0], accuracy: 8 } })).newPage();
  await w.goto(BASE); await w.getByRole('button', { name: 'Entendi' }).click();
  const okNoGl = await w.getByText('O mapa não abre neste navegador').waitFor({ timeout: 8000 }).then(() => true, () => false);
  await w.locator('.nav button').nth(2).click(); await w.getByRole('button', { name: 'Gravar caminhada livre' }).click();
  check('sem WebGL: avisa, e registro e SOS funcionam', okNoGl && await w.getByRole('button', { name: 'Voltar ao início' }).waitFor({ timeout: 6000 }).then(() => true, () => false) && await w.getByRole('button', { name: 'Emergência' }).isVisible());
  await w.screenshot({ path: `${OUT}24-sem-webgl.png` });
  await noGl.close();
  check('nenhum erro de JavaScript na jornada', errors.length === 0, errors.slice(0, 5).join(' | '));
} catch (e) {
  failures++; console.error(e);
} finally {
  await browser.close(); next?.kill('SIGKILL');
}
console.log(failures ? `\n${failures} falha(s)` : '\ntudo certo');
process.exit(failures ? 1 : 0);
