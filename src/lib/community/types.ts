export const REPORT_KINDS = ['info', 'closed', 'danger', 'fallen_tree', 'water_dry', 'mud', 'snow', 'animals'] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];

export const REPORT_LABEL: Record<ReportKind, string> = {
  info: 'Comentário', closed: 'Trilha bloqueada', danger: 'Perigo', fallen_tree: 'Árvore caída', water_dry: 'Fonte seca', mud: 'Lama ou alagado', snow: 'Neve ou gelo', animals: 'Animais',
};
/** Aviso vence: lama de três meses atrás só confunde. */
export const REPORT_DAYS: Record<ReportKind, number> = { info: 365, closed: 45, danger: 60, fallen_tree: 60, water_dry: 45, mud: 14, snow: 14, animals: 30 };

export const MAX_NOTE = 500;
export const MAX_PHOTOS = 3;

export interface TrailReport {
  id: string;
  trailId: string;
  kind: ReportKind;
  note: string;
  lat: number | null;
  lon: number | null;
  author: string;
  mine: boolean;
  photos: string[];
  confirmations: number;
  confirmedByMe: boolean;
  createdAt: string;
  expiresAt: string;
}
export interface DraftReport {
  id: string;
  trailId: string;
  trailName: string;
  kind: ReportKind;
  note: string;
  lat: number | null;
  lon: number | null;
  photos: ArrayBuffer[];
  createdAt: number;
}
