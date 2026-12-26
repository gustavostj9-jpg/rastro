/** Nascer e pôr do sol calculados no aparelho (erro de poucos minutos). Não precisa de rede. */
export function sunTimes(lat: number, lon: number, at: number): { sunrise: number; sunset: number } | null {
  const rad = Math.PI / 180, day = 86_400_000;
  const J2000 = Date.UTC(2000, 0, 1, 12);
  const n = Math.round((at - J2000) / day - lon / 360 * -1);
  const noonApprox = n - lon / 360;
  const M = (357.5291 + 0.98560028 * noonApprox) % 360;
  const C = 1.9148 * Math.sin(M * rad) + 0.02 * Math.sin(2 * M * rad) + 0.0003 * Math.sin(3 * M * rad);
  const L = (M + C + 180 + 102.9372) % 360;
  const transit = noonApprox + 0.0053 * Math.sin(M * rad) - 0.0069 * Math.sin(2 * L * rad);
  const dec = Math.asin(Math.sin(L * rad) * Math.sin(23.44 * rad));
  const cos = (Math.sin(-0.833 * rad) - Math.sin(lat * rad) * Math.sin(dec)) / (Math.cos(lat * rad) * Math.cos(dec));
  if (cos < -1 || cos > 1) return null;
  const w = Math.acos(cos) / rad / 360;
  return { sunrise: J2000 + (transit - w) * day, sunset: J2000 + (transit + w) * day };
}
