/** Modelo de domínio. Compartilhado por servidor, cliente e armazenamento local. */

/** [longitude, latitude] ou [longitude, latitude, altitude em metros] — ordem GeoJSON. */
export type Position = [number, number] | [number, number, number];
/** [oeste, sul, leste, norte] */
export type BBox = [number, number, number, number];
export interface LatLon {
  lat: number;
  lon: number;
}

export type SourceKind = 'official' | 'community' | 'demo';
export type TrailStatus = 'open' | 'partially_closed' | 'closed' | 'unknown';
export type Difficulty = 'easy' | 'moderate' | 'hard' | 'expert' | 'unknown';
export type RouteShape = 'loop' | 'out_and_back' | 'one_way' | 'branched';
export type Terrain = 'forest' | 'rock' | 'coast' | 'canyon' | 'mountain' | 'mixed';

export interface TrailSource {
  id: string;
  label: string;
  kind: SourceKind;
  licence?: string;
}

export interface TrailWarning {
  id: string;
  severity: 'info' | 'caution' | 'danger';
  title: string;
  detail?: string;
  source: string;
  official: boolean;
  /** Página para conferir ou saber mais. */
  url?: string;
  /** Se presente, desenhado no mapa em vermelho. */
  location?: Position;
  updatedAt: string;
}

/** Várias linhas quando a fonte tem trechos desconexos. Nunca ligamos lacunas por conta própria. */
export interface TrailGeometry {
  type: 'MultiLineString';
  coordinates: Position[][];
}

export interface TrailElevation {
  gainM: number | null;
  lossM: number | null;
  minM: number | null;
  maxM: number | null;
  /** [distância em m, altitude em m] */
  profile: [number, number][];
  source: string | null;
}

export interface Trail {
  id: string;
  source: TrailSource;
  sourceId: string;
  officialSourceUrl: string | null;
  name: string;
  /** A fonte não dá nome; o que aparece foi composto pelo app. */
  unnamed?: boolean;
  summary: string;
  region: string;
  countryCode: string;
  status: TrailStatus;
  difficulty: Difficulty;
  /** true quando calculada por nós e não declarada pela fonte. */
  difficultyEstimated: boolean;
  shape: RouteShape;
  terrain: Terrain;
  distanceM: number;
  durationMin: number;
  geometry: TrailGeometry;
  elevation: TrailElevation;
  start: Position;
  end: Position;
  warnings: TrailWarning[];
  /** Data dos dados na fonte. */
  lastUpdated: string | null;
  /** Última vez que consultamos a fonte. */
  lastChecked: string;
  version: string;
}

export interface TrailUpdate {
  trailId: string;
  version: string;
  changed: boolean;
  status: TrailStatus;
  warnings: TrailWarning[];
  lastUpdated: string | null;
  lastChecked: string;
  /** Só quando a geometria/metadados mudaram. */
  trail?: Trail;
}

export type PoiKind =
  | 'parking' | 'water' | 'shelter' | 'refuge' | 'viewpoint' | 'danger' | 'emergency';

export interface PointOfInterest {
  id: string;
  kind: PoiKind;
  name: string;
  note?: string;
  position: Position;
  source: TrailSource;
  lastChecked: string;
}

export interface GpsFix {
  lat: number;
  lon: number;
  accuracy: number;
  altitude: number | null;
  altitudeAccuracy: number | null;
  /** m/s */
  speed: number | null;
  /** graus a partir do norte, só confiável em movimento */
  heading: number | null;
  timestamp: number;
}

export type GapKind = 'signal' | 'paused';

export interface ActivityPoint {
  activityId: string;
  seq: number;
  lat: number;
  lon: number;
  accuracy: number;
  altitude: number | null;
  speed: number | null;
  heading: number | null;
  timestamp: number;
  /** Há uma lacuna entre o ponto anterior e este: o traço em linha reta não foi verificado. */
  gap?: GapKind;
}

export type ActivityStatus = 'recording' | 'paused' | 'finished';

export interface Activity {
  id: string;
  trailId: string | null;
  name: string;
  status: ActivityStatus;
  startedAt: number;
  endedAt: number | null;
  /** Tempo já acumulado em pausas concluídas. */
  pausedMs: number;
  pausedSince: number | null;
  distanceM: number;
  gainM: number;
  lossM: number;
  pointCount: number;
  maxAltitudeM?: number | null;
  /** Percorreu ao menos 80% da trilha escolhida. Definido ao finalizar. */
  trailCompleted?: boolean;
  /** Usou “Voltar ao início”. */
  usedReturn?: boolean;
  /** Saiu com a checagem do Modo Expedição completa. */
  checklistReady?: boolean;
  trailMeta?: { sourceKind: SourceKind; difficulty: Difficulty; distanceM: number };
  /** Estado do filtro de altitude, para retomar após fechar o app. */
  altitudeRef: number | null;
  altitudeSmooth: number | null;
  /** Se definido, a pessoa está voltando pelo traço gravado até este ponto. */
  returnFromSeq: number | null;
  regionIds: string[];
  syncedAt: number | null;
  updatedAt: number;
}

export type MarkerKind = 'car' | 'camp' | 'water' | 'danger' | 'shelter' | 'meeting' | 'other';

export interface UserMarker {
  id: string;
  kind: MarkerKind;
  lat: number;
  lon: number;
  accuracy: number | null;
  note: string;
  createdAt: number;
  activityId: string | null;
}

export type RegionStatus = 'downloading' | 'ready' | 'incomplete';

export interface OfflineRegion {
  id: string;
  name: string;
  kind: 'trail' | 'area';
  trailIds: string[];
  bbox: BBox;
  minZoom: number;
  maxZoom: number;
  tileSourceId: string;
  /** Chaves z/x/y exatas; permitem verificar e apagar sem adivinhar. */
  tiles: string[];
  tilesDone: number;
  bytes: number;
  estimatedBytes: number;
  packageVersion: string;
  status: RegionStatus;
  createdAt: number;
  updatedAt: number;
}

export interface OfflinePackage {
  schema: 1;
  version: string;
  generatedAt: string;
  trails: Trail[];
  pois: PointOfInterest[];
  emergencyGuideVersion: string;
  /** Fontes que falharam ao montar o pacote; o app avisa em vez de fingir que está completo. */
  failedSources: string[];
}

export interface User {
  id: string;
  createdAt: string;
}

export interface ProviderReport {
  id: string;
  label: string;
  kind: SourceKind;
  ok: boolean;
  count: number;
  error?: string;
}

export interface TrailSearchResult {
  trails: Trail[];
  sources: ProviderReport[];
  generatedAt: string;
}

export type ThemeMode = 'auto' | 'light' | 'dark';
export type Tolerance = 25 | 50 | 100;

/** O que a pessoa gosta. Ordena a lista; nunca esconde trilha. */
export interface TrailTaste {
  difficulty: Difficulty[];
  shape: RouteShape[];
  maxDistanceKm: number | null;
  maxGainM: number | null;
}

export interface Preferences {
  taste: TrailTaste;
  /** Ritmo em relação à estimativa da fonte: 0,8 = mais rápido; 1,3 = mais devagar. */
  pace: number;
  /** Copiar caminhadas e pontos para a conta. Só com a pessoa ligando. */
  cloudBackup: boolean;
  weatherAlerts: boolean;
  /** Última mudança, para decidir qual aparelho vale. */
  changedAt: number;
  theme: ThemeMode;
  tolerance: Tolerance;
  soundAlerts: boolean;
  disclaimerAcceptedAt: number | null;
}

export interface SyncJob {
  id: string;
  kind: 'activity' | 'marker' | 'report';
  refId: string;
  attempts: number;
  nextAttemptAt: number;
  lastError: string | null;
  createdAt: number;
}
