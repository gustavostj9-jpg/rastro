# Rastro

App de trilhas instalável no celular: mapa offline, GPS, registro do trajeto, volta guiada ao início, previsão do tempo, avisos e fotos por trilha, conquistas e guia de sobrevivência. Next.js (App Router), TypeScript, MapLibre GL, IndexedDB.

> Este aplicativo é uma ferramenta auxiliar de navegação. Não substitui mapas oficiais, equipamentos adequados, formação de sobrevivência ou serviços de emergência.

## Leia antes de levar para a montanha

- **O GPS para quando a tela apaga ou o app sai da frente.** É um limite de todo app web, no iPhone e no Android. O app mantém a tela acesa durante a atividade, marca as falhas em tracejado vermelho e retoma a gravação, mas não grava com o telefone bloqueado. Para isso é preciso GPS nativo: veja "Próximos passos".
- **Nunca foi testado em trilha real.** Os testes usam posição simulada em Chromium. Teste primeiro num lugar que você conhece, em modo avião e com mapa em papel.
- **As trilhas de demonstração são inventadas.** Aparecem como "Trilha fictícia" e o Modo Expedição só diz "Pronto para teste". No app publicado vêm desligadas.
- **O guia precisa de revisão** de um profissional de primeiros socorros antes de ir a público.

## Instalação

```bash
npm install
cp .env.example .env.local   # opcional: tudo tem padrão
npm run dev                  # http://localhost:3000
```

O modo offline só existe no build de produção:

```bash
npm run build && npm start
```

GPS e service worker exigem HTTPS, exceto em `localhost`. Para testar no telefone, use um deploy de preview da Vercel.

| Comando | O que faz |
| --- | --- |
| `npm run typecheck`, `npm run lint`, `npm test` | Tipos, lint e testes unitários |
| `npm run test:e2e` | Regras do servidor e jornada completa em Chrome real (abaixo) |
| `npm run migrate` | Cria ou atualiza as tabelas (o build já faz isso) |
| `npm run icons` | Regera ícones e telas de abertura |

A jornada usa fontes falsas, precisa de um build próprio e de um PostgreSQL **só de teste** (os testes apagam as contas dele), em `TEST_DATABASE_URL`:

```bash
NEXT_PUBLIC_TILE_URL='http://localhost:4010/tiles/{z}/{x}/{y}.png' NEXT_PUBLIC_TILE_SOURCE_ID=teste npm run build
npm run test:e2e             # usa o Chrome instalado, ou CHROMIUM=/caminho
npm run build                # refaça o build normal antes de publicar
```

Ela baixa o mapa, **desliga o servidor e a rede**, caminha, recarrega o app no meio, sai da rota, volta ao início e confere a sincronização quando a rede retorna.

## Variáveis de ambiente

Todas opcionais. Nenhuma fonte atual exige chave de API.

| Variável | Padrão | Uso |
| --- | --- | --- |
| `ENABLE_DEMO_TRAILS` | ligado só em desenvolvimento | Trilhas fictícias |
| `ENABLE_OSM` | `true` | Busca no OpenStreetMap |
| `OVERPASS_URLS` | dois servidores públicos | Servidores Overpass, em ordem de tentativa |
| `APP_USER_AGENT` | `Rastro/0.1` | Coloque seu contato: as fontes públicas pedem identificação |
| `ENABLE_IGN_ELEVATION` | `true` | Desnível pelo IGN |
| `ENABLE_RANDO66` | `true` | Trilhas oficiais dos Pyrénées-Orientales |
| `DATABASE_URL` (ou `POSTGRES_URL`) | vazio | Liga contas, cópia na nuvem, avisos e fotos |
| `BETTER_AUTH_SECRET` | derivado do banco | Assina os logins |
| `SITE_URL` | detectado na Vercel | Necessário com domínio próprio, senão o login é recusado |
| `ADMIN_EMAILS` | vazio | Quem pode apagar qualquer aviso. **Crie a conta antes de preencher**: o e-mail não é verificado |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | vazio | Botão "Continuar com Google" |
| `NEXT_PUBLIC_TILE_URL`, `_ATTRIBUTION`, `_SOURCE_ID`, `_MAX_ZOOM` | Plan IGN | Outro mapa base |

Variáveis `NEXT_PUBLIC_*` vão para o navegador. Nunca coloque segredo nelas; chaves ficam em variáveis sem esse prefixo, usadas só em `src/lib/providers` e `src/app/api`.

## Arquitetura

```
src/
  app/            páginas estáticas e api/ (Route Handlers)
  components/     casca do app, mapa, avisos, diálogos
  features/       telas: trails, navigation, activities, offline, survival, expedition, safety
  lib/
    activities/   motor de registro (funções puras) e GPX
    navigation/   volta ao início, alerta de rota, avanço
    gps/          fonte de GPS trocável e qualidade do sinal
    offline/      IndexedDB, regiões, quadrados do mapa
    maps/         MapLibre, fonte do mapa, protocolo offline
    providers/    Trail Provider Layer (só servidor)
    elevation/    altimetria IGN
    session/      estado e gravador
    sync/         atualização e envio
    weather/      previsão, riscos, pôr do sol
    community/    avisos e fotos, com rascunhos offline
    achievements/ conquistas e recordes
    account/      login e preferências
    server/       banco, autenticação, fotos (só servidor)
  types/  hooks/
db/schema.sql     tabelas do PostgreSQL, aplicadas no build
scripts/          service worker, ícones
```

Decisões que valem saber:

- **Trocar de tela não usa a rede.** Todas as telas são um único app e a troca é `pushState` (`src/lib/router.ts`). Não use `<Link>` entre telas: offline ele recarregaria a página no meio da trilha.
- **Regra fora do React.** Registro, volta e alerta são funções puras com testes.
- **Volta ao início** inverte o trajeto, corta voltas já feitas e não corta ziguezagues. Trecho sem GPS vira aviso, nunca caminho.
- **O app só atualiza quando a pessoa pede**, e nunca durante uma atividade.

### API

| Rota | Retorno |
| --- | --- |
| `GET /api/trails?bbox=o,s,l,n` | Trilhas que começam na área |
| `GET /api/trails/nearby?lat=&lon=&radius=` | Trilhas próximas e situação de cada fonte |
| `GET /api/trails/[id]` | Trilha com desnível |
| `GET /api/trails/[id]/updates?since=versão` | Status e avisos; a trilha inteira só se mudou |
| `GET /api/pois?bbox=` | Pontos de interesse |
| `GET /api/offline/package?trailId=` ou `?bbox=` | Pacote versionado |
| `GET /api/weather?lat=&lon=` | Previsão reserva (MET Norway) |
| `GET /api/weather/vigilance` | Vigilância oficial, se recente |
| `GET`, `POST /api/reports`; `POST`, `DELETE /api/reports/[id]` | Avisos da trilha, confirmar, denunciar, apagar |
| `GET /api/photos/[id]` | Foto de aviso visível |
| `POST /api/activities`, `POST /api/sync` | Envio em lotes (com login) |
| `/api/account/*`, `/api/auth/*` | Preferências, caminhadas e login |

## Fontes de mapas e dados

| Dado | Fonte | Licença |
| --- | --- | --- |
| Mapa base | [Plan IGN v2, Géoplateforme](https://cartes.gouv.fr) | Licence Ouverte 2.0 |
| Trilhas e pontos | OpenStreetMap, via Overpass | ODbL 1.0: mantenha a atribuição |
| Trilhas oficiais | [Rando66](https://rando66.fr), Département des Pyrénées-Orientales | Não encontrei licença publicada: o app usa dados factuais, com crédito e link. Peça autorização antes de uso comercial |
| Previsão | [Open-Meteo](https://open-meteo.com), pedida pelo aparelho | CC BY 4.0; plano grátis só para uso não comercial |
| Previsão reserva | [MET Norway](https://api.met.no) | CC BY 4.0 |
| Vigilância | Météo-France, por cópia pública | Licence Ouverte 2.0. A cópia atrasa: com mais de 26 h é descartada e fica só o link oficial |
| Nome de trilhas sem nome | [geo.api.gouv.fr](https://geo.api.gouv.fr), municípios | Licence Ouverte 2.0 |
| Desnível | Géoplateforme, RGE ALTI (até 5 req/s por IP) | Licence Ouverte 2.0 |

- **Não troque o mapa por `tile.openstreetmap.org`.** A [política deles](https://operations.osmfoundation.org/policies/tiles/) proíbe baixar para uso offline.
- O OpenStreetMap não informa de forma confiável se a trilha está aberta. O app mostra "Status não confirmado".
- Os servidores Overpass públicos servem para começar. Com público real, use um próprio ou contratado.
- Não há imagens de satélite. Se entrarem, precisam ser baixadas antes e a licença tem de permitir.

## Armazenamento offline

IndexedDB, banco `rastro`, com áreas separadas: `tiles`, `regions`, `trails`, `pois`, `activities`, `activityPoints`, `markers`, `preferences`, `emergency`, `syncQueue`, `weather`, `community`, `outbox`, `meta`. O código do app fica no Cache Storage, em outro lugar: atualizar o app não toca nos mapas.

- Baixar uma trilha salva o corredor de 1 km ao redor dela, zoom 9 a 16, no máximo 4000 quadrados por região.
- O download é retomável. Uma atualização só troca cada parte depois que a nova chegou.
- Cada imagem é conferida; o Modo Expedição refaz a conferência antes de sair.
- Uma região em uso por atividade ativa não pode ser apagada.
- Cada ponto do GPS é gravado na hora.
- Para mudar o esquema, aumente `DB_VERSION` em `src/lib/offline/db.ts` e acrescente um bloco `if (from < N)`.

## Como adicionar um TrailProvider

1. Crie `src/lib/providers/minha-fonte.ts` implementando `TrailProvider`:

```ts
export class ParcProvider implements TrailProvider {
  readonly source = { id: 'pnr-pc', label: 'PNR Pyrénées Catalanes', kind: 'official', licence: '…' } as const;
  readonly idPrefix = 'pnr-pc';
  covers(lat: number, lon: number) { return lat > 42.3 && lat < 42.9 && lon > 1.7 && lon < 2.6; }
  async searchNearby(query, signal) { /* buscar e normalizar com withVersion() */ }
  async getTrail(id, signal) { /* … */ }
  async getTrailUpdates(id, since, signal) { const t = await this.getTrail(id, signal); return t && diffUpdate(t, since); }
  async getPointsOfInterest(bbox, signal) { /* … */ }
}
```

2. Inclua em `createProviders()`, em `registry.ts`.

Regras: ids começam com `idPrefix:`; nunca devolva `status: 'open'` sem a fonte afirmar; lacunas no traçado viram linhas separadas; lance erro quando a fonte falhar, em vez de lista vazia. O registro cuida de prazos, falhas e repetidas (a oficial vence).

## Contas, avisos e fotos

Sem banco, essa parte some do app e o resto funciona igual. Para ligar na Vercel: projeto → **Storage** → criar um Postgres (Neon) → conectar ao projeto → **Redeploy**. O build cria as tabelas.

- **Cópia na nuvem vem desligada.** Trajetos revelam onde a pessoa mora; ela liga em Conta, e só ela os vê.
- **Avisos e fotos são públicos**, com primeiro nome e inicial. Fotos são refeitas no servidor, o que remove local e dados da câmera.
- Escritos sem rede ficam no aparelho e saem quando a internet volta.
- Limites: 10 avisos por dia, 3 fotos por aviso. Três denúncias escondem o aviso até um administrador ver.
- Apagar a conta apaga tudo dela no servidor.
- Conquistas são calculadas no aparelho e não premiam velocidade, noite nem mau tempo.

Quem publica o app responde por esse conteúdo e pelos dados pessoais. Antes de abrir ao público, inclua aviso legal, política de privacidade e contato para remoção.

## Deploy na Vercel

1. Suba o projeto para um repositório Git e importe na Vercel. O framework é detectado; não mude o comando de build, porque `npm run build` também gera o `sw.js`.
2. Defina `APP_USER_AGENT` com seu contato.
3. Depois do deploy, abra `/sw.js`: deve aparecer código, não erro 404.
4. No telefone: abra o endereço, instale (iPhone: Compartilhar → Adicionar à Tela de Início), baixe uma trilha, ligue o modo avião e abra de novo.

Se o projeto tiver Deployment Protection, o `manifest` e o `sw.js` podem falhar nos previews.

## Limitações

- iPhone: sem vibração, sem nível de bateria e sem aviso de instalação automático. O checklist pede para conferir a bateria a olho.
- O navegador pode apagar dados se faltar espaço. Instalar o app reduz o risco.
- O app não sabe se há rede celular. Por isso os números de emergência ficam sempre visíveis.
- O mapa padrão cobre a França. Para outros países configure `NEXT_PUBLIC_TILE_URL`; números de emergência ficam em `src/features/safety/emergency.ts`.
- Desnível pelo GPS é aproximado. Trilhas do OpenStreetMap com mais de 60 km não aparecem.
- A previsão é por ponto e pode errar na montanha. O app não avalia avalanche e só aponta o link oficial para risco de incêndio.
- Sem internet durante a caminhada, os avisos de tempo usam a última previsão salva.
- Não há recuperação de senha nem verificação de e-mail: exigem um serviço de envio.
- Fotos ficam no banco. Com muito uso, mova para um armazenamento de arquivos.

## Próximos passos

1. **GPS com tela apagada:** empacotar com Capacitor e implementar `GpsSource` (`src/lib/gps/source.ts`). O resto não muda.
2. Mais fontes oficiais (parques e outros departamentos) e fechamentos em tempo real.
3. Recuperação de senha por e-mail.
4. Rota alternativa, volta ao estacionamento e ao ponto seguro mais próximo: exigem roteamento offline. O diálogo "Voltar ao início" é o ponto de entrada.
