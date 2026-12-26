export type Sky = 'clear' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';

export interface HourForecast {
  t: number;
  sky: Sky;
  tempC: number;
  /** Sensação com vento, quando dá para saber. */
  feelsC: number;
  precipMm: number;
  windKmh: number;
  /** null quando a fonte não prevê rajadas. */
  gustKmh: number | null;
}
export interface Forecast {
  lat: number;
  lon: number;
  /** Altitude usada: a mais alta da trilha, onde o tempo é pior. */
  elevationM: number | null;
  source: 'open-meteo' | 'met-norway';
  fetchedAt: number;
  hours: HourForecast[];
}
export interface Vigilance {
  department: string;
  /** Emissão do boletim. */
  issuedAt: string;
  alerts: { phenomenon: string; level: 'yellow' | 'orange' | 'red'; from: string; to: string }[];
}
