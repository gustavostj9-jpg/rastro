import type { Trail } from '@/types';
import type { WeatherRisk } from '@/lib/weather/assess';
import type { GuideCategory } from './content';

export interface Tip { id: string; text: string; article: GuideCategory }

/** Dicas para esta trilha, nesta época e com este tempo. As mais urgentes primeiro; no máximo quatro. */
export function tipsFor(trail: Trail, now: number, risks: WeatherRisk[]): Tip[] {
  const month = new Date(now).getMonth() + 1;
  const high = trail.elevation.maxM ?? 0;
  const has = (id: WeatherRisk['id']) => risks.some((r) => r.id === id);
  const all: [boolean, Tip][] = [
    [has('storm'), { id: 'storm', article: 'storm', text: 'Trovoada na previsão. Combine já o ponto em que você dá meia-volta.' }],
    [has('snow') || ((month >= 11 || month <= 4) && high >= 1600), { id: 'snow', article: 'snow', text: `${high >= 1600 ? `A trilha chega a ${Math.round(high)} m. ` : ''}Pode haver neve ou gelo: consulte o boletim de avalanche e as condições antes de sair.` }],
    [has('dark'), { id: 'dark', article: 'night', text: 'Lanterna com pilha cheia, uma por pessoa. A do telefone gasta a bateria do GPS.' }],
    [has('rain') || trail.terrain === 'canyon', { id: 'river', article: 'river', text: 'Riacho que você passou seco na ida pode estar fundo na volta. Não atravesse se a água subiu.' }],
    [has('heat') || (month >= 6 && month <= 9), { id: 'heat', article: 'heat', text: 'Saia cedo e leve pelo menos 2 litros por pessoa. No verão muitas fontes da região secam.' }],
    [month >= 7 && month <= 9, { id: 'fire', article: 'fire', text: 'Até meados de setembro o acesso aos maciços pode ser proibido pelo risco de incêndio. Confira no dia.' }],
    [has('cold') || has('wind'), { id: 'cold', article: 'hypothermia', text: 'Frio com vento esfria rápido quem para. Tenha uma camada seca guardada só para as pausas.' }],
    [trail.shape === 'one_way', { id: 'oneway', article: 'preparation', text: 'A trilha não volta ao ponto de partida. Resolva a volta antes: carro na chegada, ônibus ou carona.' }],
    [trail.durationMin >= 300, { id: 'long', article: 'preparation', text: 'Saída longa. Defina uma hora de meia-volta e leve bateria externa.' }],
    [trail.difficulty === 'hard' || trail.difficulty === 'expert', { id: 'hard', article: 'fractures', text: 'Trilha exigente. Vá acompanhado e leve faixa e manta térmica.' }],
    [month >= 4 && month <= 10, { id: 'ticks', article: 'animals', text: 'Época de carrapatos: calça comprida, e confira pernas, axilas e virilha ao voltar.' }],
    [true, { id: 'tell', article: 'preparation', text: 'Diga a alguém qual trilha vai fazer e a que hora deve ligar 112 se você não der notícia.' }],
  ];
  return all.filter(([when]) => when).map(([, t]) => t).slice(0, 4);
}
