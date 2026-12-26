/** Guia embutido no app: abre sem rede. Ao mudar qualquer texto, mude também GUIDE_VERSION. */
export const GUIDE_VERSION = '2026.12.2';

export type GuideCategory =
  | 'lost' | 'orientation' | 'water' | 'hypothermia' | 'heat' | 'heatstroke' | 'storm' | 'shelter'
  | 'wounds' | 'fractures' | 'bleeding' | 'animals' | 'signals' | 'preparation'
  | 'cpr' | 'fire' | 'river' | 'snow' | 'night';

export interface GuideArticle {
  id: GuideCategory;
  title: string;
  lead: string;
  urgent?: boolean;
  steps: string[];
  avoid?: string[];
  callWhen?: string;
}

export const DISCLAIMER =
  'Este aplicativo é uma ferramenta auxiliar de navegação. Não substitui mapas oficiais, equipamentos adequados, formação de sobrevivência ou serviços de emergência.';

export const GUIDE_NOTE =
  'Orientação geral de segurança. Não substitui profissionais, serviços de emergência ou um curso de primeiros socorros.';

export const GUIDE: GuideArticle[] = [
  {
    id: 'cpr', title: 'Não respira', urgent: true,
    lead: 'Pessoa caída que não responde e não respira normalmente: comece a massagem já.',
    steps: [
      'Sacuda os ombros e chame. Sem resposta, incline a cabeça para trás e observe o peito por 10 segundos.',
      'Respiração ausente ou só suspiros espaçados conta como não respirar.',
      'Ligue 112 ou 15 no viva-voz. Mande alguém buscar um desfibrilador, se houver perto.',
      'Deite a pessoa em chão firme. Ponha o calcanhar da mão no centro do peito, a outra por cima, braços esticados.',
      'Comprima forte, 5 a 6 cm, de 100 a 120 vezes por minuto. Deixe o peito voltar todo a cada vez.',
      'Se souber, faça 2 ventilações a cada 30 compressões. Se não souber, só comprima, sem parar.',
      'Reveze a cada 2 minutos. Continue até a pessoa voltar a respirar ou o socorro assumir.',
      'Atingido por raio, afogado ou criança: as ventilações fazem mais diferença. Faça se souber.',
    ],
    avoid: ['Não tenha medo de quebrar costela: parar é pior.', 'Se respira normalmente mas não acorda, não comprima: deite de lado e vigie.'],
    callWhen: 'Sempre, antes ou durante a primeira compressão.',
  },
  {
    id: 'bleeding', title: 'Hemorragias', urgent: true,
    lead: 'Sangue que jorra ou encharca um pano em segundos mata em minutos. Aperte agora.',
    steps: [
      'Aperte forte e direto sobre a ferida, com pano limpo ou com a mão protegida. Não alivie para olhar.',
      'Deite a pessoa e ligue 112 ou 15 no viva-voz, sem parar de apertar.',
      'Se parou, mantenha a pressão com uma faixa larga e firme.',
      'Braço ou perna que continua sangrando apesar da pressão, ou quando não dá para apertar: aplique um torniquete entre a ferida e o tronco, alguns centímetros acima dela, nunca sobre uma articulação. Aperte até o sangue parar.',
      'Anote a hora do torniquete e deixe-o à vista.',
      'Agasalhe a pessoa: quem perde sangue esfria rápido.',
    ],
    avoid: [
      'Não retire objeto cravado; pressione em volta dele.',
      'Não afrouxe o torniquete depois de colocado. Só o socorro retira.',
      'Não dê comida nem bebida.',
    ],
    callWhen: 'Sempre que o sangramento for forte ou não parar com pressão.',
  },
  {
    id: 'lost', title: 'Estou perdido', urgent: true,
    lead: 'Pare. A maioria piora a situação andando sem saber para onde.',
    steps: [
      'Pare, sente, beba água e respire. Não decida nada nos primeiros minutos.',
      'Abra o mapa e confira sua posição e a precisão do GPS.',
      'Se gravou o trajeto, use “Voltar ao início” e siga o caminho que já percorreu.',
      'Sem trajeto: volte só até o último ponto que você reconhece com certeza.',
      'Sem certeza, noite chegando, neblina ou alguém ferido: fique onde está, abrigue-se e peça ajuda.',
      'Suba até uma área próxima, segura e aberta só se for para conseguir sinal ou ser visto.',
      'Avise alguém por SMS: a mensagem pode passar onde a ligação não completa.',
    ],
    avoid: [
      'Não corte caminho por barrancos nem siga riachos morro abaixo: costumam terminar em cachoeiras e paredões.',
      'Não separe o grupo.',
      'Não ande à noite em terreno que você não conhece.',
    ],
    callWhen: 'Ligue 112 cedo, ainda com luz e bateria. Não precisa estar ferido.',
  },
  {
    id: 'hypothermia', title: 'Hipotermia', urgent: true,
    lead: 'Acontece até com 10 °C, se houver vento e roupa molhada.',
    steps: [
      'Sinais: tremor forte, fala enrolada, tropeços, confusão. Se o tremor parou e a pessoa está sonolenta, é grave.',
      'Tire do vento e do chão. Isole por baixo com mochila, corda ou galhos.',
      'Troque a roupa molhada por seca, com movimentos suaves.',
      'Cubra tudo, inclusive cabeça e pescoço. Use a manta térmica por fora de uma camada seca.',
      'Aqueça o tronco: corpo a corpo ou garrafa morna enrolada em pano.',
      'Se estiver bem acordada e engolir sem dificuldade, dê bebida morna e doce.',
    ],
    avoid: ['Não esfregue braços e pernas.', 'Não dê álcool.', 'Não faça andar nem movimente bruscamente quem está confuso ou sonolento.'],
    callWhen: 'Confusão, sonolência, tremor que parou ou inconsciência.',
  },
  {
    id: 'heatstroke', title: 'Insolação', urgent: true,
    lead: 'Pele muito quente com confusão ou desmaio é emergência. Resfrie antes de tudo.',
    steps: [
      'Ligue 112 ou 15.',
      'Leve para a sombra e tire o excesso de roupa.',
      'Molhe o corpo inteiro com água fresca e abane sem parar. Se houver riacho raso e seguro, use-o, mantendo a cabeça fora da água.',
      'Coloque panos molhados no pescoço, axilas e virilha e troque quando esquentarem.',
      'Continue resfriando até o socorro chegar ou a pessoa voltar ao normal.',
      'Inconsciente, mas respirando: deite de lado.',
    ],
    avoid: ['Não dê bebida a quem está confuso, vomitando ou desmaiado.', 'Não espere “passar”.'],
    callWhen: 'Confusão, desmaio, convulsão ou pele muito quente. Sempre.',
  },
  {
    id: 'heat', title: 'Calor',
    lead: 'Sede forte, dor de cabeça e cãibras avisam antes da insolação.',
    steps: [
      'Pare à sombra ao primeiro sinal de tontura, náusea, cãibra ou suor excessivo.',
      'Afrouxe a roupa, molhe o rosto e o pescoço, deite com as pernas elevadas.',
      'Beba aos poucos e coma algo salgado.',
      'Espere melhorar de verdade. Depois volte pelo caminho mais fácil, não siga subindo.',
      'Para prevenir: comece cedo, pare entre 12h e 16h, cubra a cabeça e beba antes de ter sede.',
    ],
    avoid: ['Não beba vários litros de água de uma vez sem comer nada.'],
    callWhen: 'Não melhorou em 30 minutos, ou apareceu confusão, desmaio ou vômito.',
  },
  {
    id: 'storm', title: 'Tempestade', urgent: true,
    lead: 'Trovão audível já é perigo de raio. Desça antes de chover.',
    steps: [
      'Saia de cumes, cristas, campos abertos e perto de árvores isoladas.',
      'Menos de 30 segundos entre raio e trovão: o perigo está sobre você.',
      'Abrigue-se num prédio ou carro fechado. Sem isso, procure mata baixa e uniforme ou uma depressão seca.',
      'Afaste bastões, cordas molhadas e outros metais.',
      'Em grupo, mantenham mais de 10 m entre as pessoas.',
      'Sem abrigo nenhum: agache sobre a mochila, com os pés juntos, sem deitar.',
      'Espere 30 minutos depois do último trovão.',
      'Chuva forte no Mediterrâneo enche riachos em minutos. Saia de cânions e leitos, mesmo secos.',
    ],
    avoid: ['Não se abrigue na entrada de grutas nem sob pedras salientes.', 'Não atravesse água corrente que subiu.', 'Não toque em cabos, cercas e correntes fixas.'],
    callWhen: 'Alguém foi atingido. Pode tocar na pessoa: ela não fica eletrizada. Se não respira, comece a massagem cardíaca.',
  },
  {
    id: 'orientation', title: 'Orientação',
    lead: 'Confirme a posição antes de se perder, não depois.',
    steps: [
      'Compare o mapa com o terreno a cada cruzamento: rio, crista, estrada, povoado.',
      'Olhe para trás com frequência. Na volta, o caminho parece outro.',
      'Marcas na França: amarelo indica trilhas locais (PR), branco e vermelho as de longa distância (GR), amarelo e vermelho as regionais (GRP). Um X quer dizer direção errada.',
      'Sem ver marca por uns 10 minutos, volte à última que viu.',
      'Se o app mostra “GPS impreciso”, espere parado num lugar aberto antes de decidir.',
      'Leve mapa em papel e bússola. Bateria acaba.',
      'Pelo sol, no hemisfério norte: por volta do meio-dia solar ele está ao sul.',
    ],
    avoid: ['Não siga o ponto do GPS às cegas: em cânions ele pode errar dezenas de metros.'],
  },
  {
    id: 'water', title: 'Água',
    lead: 'Água limpa à vista não é água segura.',
    steps: [
      'Leve pelo menos 1,5 a 2 litros por pessoa para meio dia; mais no calor.',
      'Trate toda água natural: ferva por 1 minuto (3 minutos acima de 2000 m), ou use filtro ou pastilhas conforme o rótulo.',
      'Prefira água corrente, acima de pastos, trilhas e construções.',
      'Água turva: coe num pano antes de tratar.',
      'No sul da França, muitas fontes secam no verão. Não dependa de um ponto do mapa.',
    ],
    avoid: ['“Eau non potable” quer dizer água não potável.', 'Não beba água do mar nem urina.', 'Não economize água estando com sede: beba e reduza o esforço.'],
  },
  {
    id: 'shelter', title: 'Abrigo',
    lead: 'Se vai passar a noite fora, decida com pelo menos uma hora de luz.',
    steps: [
      'Escolha lugar seco e plano, fora do vento, longe de riacho, barranco e galhos mortos.',
      'Isole-se do chão primeiro: folhas secas, galhos, mochila, corda. O chão rouba mais calor que o ar.',
      'Faça pequeno. Abrigo grande não esquenta.',
      'Vista tudo que tem antes de sentir frio e troque a roupa molhada.',
      'Deixe algo colorido ou refletivo à vista para o resgate.',
      'Em grupo, fiquem juntos.',
    ],
    avoid: ['Não faça fogo na mata do sul da França: é proibido em muitas áreas e épocas, e o fogo se espalha rápido.', 'Não queime nada dentro de abrigo fechado.'],
  },
  {
    id: 'wounds', title: 'Ferimentos',
    lead: 'Limpar bem com água vale mais que qualquer pomada.',
    steps: [
      'Lave as mãos ou use luvas.',
      'Lave a ferida com bastante água potável até sair a sujeira.',
      'Seque em volta e cubra com curativo limpo.',
      'Bolha: proteja sem estourar. Se já abriu, lave e cubra.',
      'Queimadura: água fresca corrente por 20 minutos e cubra sem apertar.',
      'Cheque a vacina de tétano ao voltar.',
    ],
    avoid: ['Não passe álcool dentro da ferida.', 'Não use gelo, manteiga ou pasta em queimadura.'],
    callWhen: 'Ferida funda, aberta, no rosto, em articulação, mordida, ou queimadura maior que metade da palma da mão.',
  },
  {
    id: 'fractures', title: 'Fraturas',
    lead: 'Imobilize como está. Não tente colocar no lugar.',
    steps: [
      'Pergunte onde dói e compare com o outro lado: inchaço, deformação, incapacidade de apoiar.',
      'Braço ou punho: apoie contra o corpo com uma tipoia de camiseta ou lenço.',
      'Perna ou tornozelo: não deixe andar. Calce dos dois lados com mochila e roupas.',
      'Se precisar imobilizar, acolchoe e prenda acima e abaixo da lesão, sem apertar.',
      'Confira dedos: frios, roxos ou dormentes significam que está apertado demais.',
      'Agasalhe. Quem fica parado esfria rápido.',
      'Queda alta, dor no pescoço ou nas costas: não mova a pessoa, a não ser que haja perigo imediato.',
    ],
    avoid: ['Não puxe nem endireite o membro.', 'Não dê comida nem bebida: pode precisar de cirurgia.'],
    callWhen: 'Não consegue andar, osso visível, deformação, pancada na cabeça, pescoço ou costas.',
  },
  {
    id: 'animals', title: 'Animais',
    lead: 'Quase todo acidente vem de surpresa ou de proximidade.',
    steps: [
      'Cobra: afaste-se. Se picou, sente a pessoa, tire anéis e relógio, mantenha o membro parado e ligue 15 ou 112.',
      'Cão de rebanho (patou): pare, fale calmo, não encare, segure seu cão junto e contorne o rebanho de longe. Não corra.',
      'Abelhas e vespas: afaste-se e raspe o ferrão. Inchaço no rosto, falta de ar ou tontura é alergia grave: ligue já e use a caneta de adrenalina, se houver.',
      'Carrapato: puxe reto, rente à pele, com pinça ou gancho próprio. Desinfete e anote a data. Mancha vermelha que cresce nas semanas seguintes exige médico.',
      'Javali: dê espaço e saída livre, sobretudo com filhotes.',
      'Lagarta processionária (fileira nos pinheiros): não toque e mantenha cães longe.',
    ],
    avoid: ['Picada de cobra: não corte, não chupe, não faça torniquete, não ponha gelo e não tente capturar a cobra.'],
    callWhen: 'Toda picada de cobra, falta de ar, inchaço no rosto ou mal-estar depois de uma picada.',
  },
  {
    id: 'signals', title: 'Sinalização de emergência',
    lead: 'Fique visível, repita o sinal e não saia do lugar depois de pedir ajuda.',
    steps: [
      'Sinal alpino: 6 apitos, luzes ou gritos por minuto. Espere 1 minuto e repita. A resposta são 3 por minuto.',
      'Para o helicóptero, dois braços levantados em Y: “sim, preciso de ajuda”.',
      'Um braço para cima e outro para baixo, em diagonal como em N: “não preciso de ajuda”.',
      'Prenda tudo que possa voar e proteja os olhos. Só se aproxime quando a tripulação chamar.',
      'À noite, aponte a lanterna para cima ou para o chão, nunca para os olhos do piloto.',
      'Ao ligar, diga: coordenadas, quantas pessoas, o que aconteceu, tempo no local e seu número. Não desligue primeiro.',
      'Surdos, ou quando não puder falar: 114 por SMS, na França.',
    ],
    avoid: ['Não faça esses sinais sem precisar: eles acionam resgate.'],
  },
  {
    id: 'preparation', title: 'Antes da trilha',
    lead: 'Alguém em casa precisa saber onde você vai e a que horas volta.',
    steps: [
      'Diga a alguém o trajeto, o horário de volta e quando deve chamar socorro se você não aparecer.',
      'Veja a previsão da Météo-France no dia.',
      'No verão, veja se o acesso aos maciços está proibido por risco de incêndio, no site da prefeitura do departamento.',
      'Baixe o mapa e teste em modo avião antes de sair de casa.',
      'Bateria cheia, bateria externa e telefone protegido do frio.',
      'Mochila: água, comida extra, capa de chuva, agasalho, lanterna, apito, manta térmica, primeiros socorros, mapa em papel e bússola.',
      'Defina uma hora de meia-volta. Chegou a hora, volte, mesmo sem ter chegado ao destino.',
      'Com neve ou inverno na montanha, consulte o boletim de avalanche. Este app não avalia esse risco.',
    ],
  },
  {
    id: 'fire', title: 'Incêndio na mata', urgent: true,
    lead: 'O fogo sobe encosta mais rápido do que você corre. Saia para o lado e para baixo.',
    steps: [
      'Viu fumaça ou fogo: ligue 18 ou 112 com sua posição e o rumo da fumaça.',
      'Afaste-se de lado em relação ao vento, nunca à frente do fogo.',
      'Desça se for seguro. Evite subir, cristas e vales estreitos, que puxam o fogo.',
      'Procure área sem vegetação: estrada, pedreira, campo lavrado, água ou terreno já queimado.',
      'Cubra pele e cabelo com algodão ou lã e respire junto ao chão por um pano.',
      'Cercado: deite num ponto sem vegetação, rosto no chão, pés voltados para o fogo.',
      'Perto de casa ou carro fora da mata, entre e feche tudo: protege mais que correr.',
    ],
    avoid: ['Roupa sintética derrete na pele.', 'Não volte para buscar mochila ou carro.', 'Nunca acenda fogo nem fume na mata no sul da França.'],
    callWhen: 'Ao primeiro sinal de fumaça, mesmo que pareça pequena.',
  },
  {
    id: 'night', title: 'Anoiteceu na trilha', urgent: true,
    lead: 'Decida enquanto ainda enxerga: seguir devagar por caminho conhecido ou parar.',
    steps: [
      'Pare, vista o agasalho e pegue a lanterna antes de escurecer de vez.',
      'Avise quem espera por você. Se não houver sinal, tente SMS.',
      'Só siga se a trilha for larga, conhecida e sem precipício. Use “Voltar ao início”.',
      'Ande devagar, juntos, com a luz no chão alguns passos à frente.',
      'Terreno exposto, dúvida no caminho ou sem lanterna: pare num lugar abrigado e espere o dia.',
      'Baixe o brilho da tela e feche outros apps: a bateria agora é do GPS e da ligação.',
    ],
    avoid: ['Não corte caminho no escuro.', 'Não use a lanterna do telefone se for a única bateria que resta.'],
    callWhen: 'Se não consegue avançar nem passar a noite com segurança.',
  },
  {
    id: 'river', title: 'Riachos e cheias',
    lead: 'Água na altura do joelho e rápida já derruba um adulto.',
    steps: [
      'Procure ponte ou trecho largo e raso, sem quedas nem galhos logo abaixo.',
      'Jogue um galho: se passa mais rápido do que você anda, não entre.',
      'Solte a fivela da barriga e do peito da mochila, para poder largá-la.',
      'Atravesse calçado, de frente para a corrente, com bastão como terceiro apoio.',
      'Em cânion, observe: água turva, barulho crescente ou galhos descendo indicam cheia. Suba já.',
      'Caiu: solte a mochila, pés para frente e na superfície, e nade de costas em diagonal até a margem.',
    ],
    avoid: ['Não atravesse água turva ou acima do joelho.', 'Não acampe nem descanse em leito seco.', 'Não se amarre a uma corda para atravessar.'],
    callWhen: 'Alguém foi levado ou ficou ilhado.',
  },
  {
    id: 'snow', title: 'Neve e gelo',
    lead: 'De novembro a maio pode haver neve dura acima de 1500 m, mesmo com sol na vila.',
    steps: [
      'Leia o boletim de avalanche da Météo-France do maciço no dia.',
      'Neve dura em encosta inclinada exige crampons e piolet, e saber usar. Sem eles, volte.',
      'Saia cedo: com o sol, a neve amolece e desliza.',
      'Evite encostas entre 30 e 45 graus carregadas de neve e o que está embaixo delas.',
      'Cristas podem ter cornijas: mantenha distância da borda.',
      'Pele branca, fria e sem sensibilidade é congelamento: abrigue, aqueça no corpo e procure atendimento.',
      'Óculos escuros e protetor: a neve reflete quase todo o sol.',
    ],
    avoid: ['Não siga pegadas achando que são o caminho.', 'Não esfregue pele congelada nem use calor direto.'],
    callWhen: 'Avalanche com pessoa soterrada: ligue 112 e comece a buscar na hora. Os primeiros 15 minutos decidem.',
  },
];
