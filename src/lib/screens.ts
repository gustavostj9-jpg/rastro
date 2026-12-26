export const SCREENS = ['', 'mapa', 'minha-trilha', 'offline', 'sobrevivencia', 'expedicao', 'trilha'] as const;
export type Screen = (typeof SCREENS)[number];
