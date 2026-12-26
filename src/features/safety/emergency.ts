export interface EmergencyNumber { number: string; label: string; detail: string; sms?: boolean }

/** Para outro país, acrescente uma entrada. A tela não muda. */
const BY_COUNTRY: Record<string, EmergencyNumber[]> = {
  FR: [
    { number: '112', label: 'Emergência', detail: 'Número único europeu' },
    { number: '15', label: 'SAMU', detail: 'Urgência médica' },
    { number: '18', label: 'Bombeiros', detail: 'Acidente, fogo, resgate' },
    { number: '114', label: 'Por SMS', detail: 'Surdos ou quem não pode falar', sms: true },
  ],
};
const DEFAULT: EmergencyNumber[] = [{ number: '112', label: 'Emergência', detail: 'União Europeia e vários outros países' }];

export const emergencyNumbers = (country = 'FR') => BY_COUNTRY[country] ?? DEFAULT;

/** Frase pronta em francês: quem liga sob estresse, em outra língua, só precisa ler. */
export const frenchScript = (coords: string | null) =>
  `Bonjour, je suis en randonnée et j’ai besoin de secours. ${coords ? `Ma position GPS est : ${coords}.` : 'Je ne connais pas ma position exacte.'} Je parle portugais.`;
