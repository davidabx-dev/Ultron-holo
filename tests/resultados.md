# Relatório de verificação

O teste usou Node.js 24.22.3 e Chromium 156 no Linux. As medições de software dependem da carga da máquina.

## Áudio e controles

- Os 16 testes de análise e movimento passaram, incluindo silêncio, tom contínuo, fala sintética com pausas, batidas, agudos no contratempo, alteração de andamento e interrupção da fala.
- O navegador identificou 42 de 42 bumbos de *Pulso*, sem eventos extras. O erro máximo do mapa foi 1,70 ms. Os atrasos até o primeiro quadro em uma simulação a 30, 60 e 120 quadros por segundo estão em [audio.md](audio.md).
- Com o microfone simulado, o tempo entre o centro da janela de amostras e a entrega ao JavaScript teve mediana de 18,57 ms e percentil 95 de 20,23 ms em 212 janelas. O teste exclui a latência física de captura e exibição.
- Passaram reprodução, pausa, parada, busca, troca de arquivo, repetição, Mix, cancelamento de permissão pendente, recusa do microfone, recuperação com arquivo e caminho alternativo via AnalyserNode.
- A interface respondeu aos controles de rotação, ocultação, sensibilidade e sincronia. A exportação gerou um PNG sRGB de 3.072 × 3.072 pixels. A versão portátil funcionou em uma página isolada sem requisições externas. O navegador gerenciado bloqueou a navegação direta pelo protocolo de arquivo local.

## Enquadramento

O teste leu cada pixel do canvas sem controles. Considerou como luz qualquer canal RGB acima de zero. Conferiu as oito câmeras em repouso e com os máximos simultâneos de voz e batida nas três primeiras proporções. Incluiu o meio das transições, reações individuais, telas menores e troca de orientação. Todas as 66 capturas tinham pelo menos 12% de preto em cada borda.

| Resolução | Menor margem |
| --- | ---: |
| 900 × 900 | 14,33% |
| 1280 × 720 | 14,58% |
| 720 × 1280 | 14,17% |
| 390 × 844 | 13,33% |
| 844 × 390 | 13,33% |

O vídeo demonstrativo de dez segundos tem 300 quadros em H.264, 1080 × 1080, 30 quadros por segundo, sem áudio. Os quadros foram gerados individualmente com tempos fixos.

## Desempenho em tempo real

O Chromium sem janela usou SwiftShader em CPU com dois núcleos disponíveis, em 1280 × 720. Nos primeiros 12 segundos mediu 7,57 quadros por segundo. Nos cinco segundos seguintes, após a redução de detalhes, a média ficou em 9,80. A cena voltou a aparecer depois de uma interrupção simulada do contexto WebGL, sem erro gráfico.

A máquina de teste ficou abaixo das metas de 30 e 60 quadros por segundo. O vídeo pré-renderizado permite conferir o movimento a 30 quadros por segundo. Não houve teste em celular físico, GPU integrada ou dedicada, nem com um microfone físico.

## Lúcia, brilho da voz e repouso

Medido no ramo `claude/lucia-brilho-voz`, com Node.js 22.23.5 e Chromium 1243 no Linux, com SwiftShader.

- **Análise e movimento.** Passaram 15 dos 16 testes. Falhou "Três vozes de síntese com pausas, sem disparos de bumbo": a voz `kal` do flite gerou um bumbo falso em 2,32 s, com força 0,32. Nesta máquina, a versão anterior falha do mesmo jeito.
- **Interface.**
  - A Lúcia carrega, toca e mostra a legenda.
  - **Movimento em repouso** vai a 200% e volta a 100% com **Restaurar padrões**.
  - O arquivo de voz da pessoa volta depois da Lúcia, mesmo passando pela Demonstração.
  - O roteiro anterior também passou.
  - A versão portátil passou sem rede, com as cinco falas embutidas.
- **Transporte de áudio.** 42 de 42 bumbos, com erro máximo de 1,70 ms.
- **Vistas.** Menores margens:

  | Resolução | Menor margem |
  | --- | ---: |
  | 900 × 900 | 14,33% |
  | 1280 × 720 | 15,14% |
  | 720 × 1280 | 14,17% |
  | 390 × 844 | 13,33% |
  | 844 × 390 | 13,59% |

- **Margens no tempo** (`test:margins`).
  - Em 390 × 844, a menor margem foi 13,33%, com movimento em 100% e em 200%.
  - Em 720 × 720 com 200%, foi 14,03%.
  - No mesmo método, a versão anterior chegou a 12,82% em 390 × 844.
  - Uma primeira versão do balanço, em volta do eixo vertical, chegou a 11,54% e foi trocada pelo balanço no plano da tela.
- **Movimento**, medido em quadros de 720 × 720 borrados, nos últimos 6 s de repouso do vídeo:
  - a silhueta muda 13,2% a cada segundo (antes, 9,8%);
  - a diferença média entre quadros separados por 1/3 s subiu de 1,47 para 2,18 níveis de cinza.
- **Voz.** Com um controle sem os pulsos, a luz da fala percorreu, em cerca de 0,5 s, a faixa de 40 a 140 pixels a partir do núcleo. O brilho médio da imagem subiu de 2 a 5 níveis.
- **Desempenho no SwiftShader.** As duas versões mediram 8,6 quadros por segundo nos primeiros 12 s. Não houve medição em GPU real.

## Anel de neon, inchaço e música

Medido no ramo `claude/lucia-brilho-voz`, com Node.js 22.23.5 e Chromium 1243 no Linux, com SwiftShader.

- **Análise e movimento.** Passaram 21 dos 22 testes. Continua falhando só "Três vozes de síntese com pausas, sem disparos de bumbo", como na versão anterior.
  - Bumbo: o pulso pelos fios some em 0,25 s.
  - Palma: o tranco no giro chega a cerca de 2,2°, alterna o lado e volta com a mola.
  - Voz na música: acende como a fala quando não há arquivo de voz, e um arquivo de voz tem prioridade.
- **Detector de voz na música** (`tests/vocals.test.ts`). Numa mistura sintética com voz no centro, a 44,1 kHz e a 48 kHz, acendeu 100% dos quadros do canto e 0% antes dele. Áudio mono não passa pelo detector.
- **Worker da página.** Na trilha *Pulso*, a decodificação e a análise, com a voz, levaram cerca de 2 s no Chromium. A voz acendeu 21% dos quadros, com média de 0,06, e passou de 0,5 em 2,5% deles. A trilha não tem voz: isso é erro do detector.
- **Interface.** O roteiro passou no servidor de desenvolvimento e na versão portátil.
- **Transporte de áudio.** 42 de 42 bumbos, com erro máximo de 1,70 ms.
- **Vistas.** Menores margens:

  | Resolução | Menor margem |
  | --- | ---: |
  | 900 × 900 | 14,33% |
  | 1280 × 720 | 14,86% |
  | 720 × 1280 | 14,03% |
  | 390 × 844 | 13,33% |
  | 844 × 390 | 13,59% |

- **Margens no tempo** (`test:margins`, agora também com a trilha *Pulso* inteira):
  - Lúcia em 390 × 844, com movimento em 100% e em 200%: 13,33%;
  - Lúcia em 720 × 720 com 200%: 14,03%;
  - *Pulso* em 390 × 844 com 100%: 12,05%, a 0,05 ponto do limite.
- **Inchaço.** Quatro quadros da fala, com e sem inchaço, em 720 × 720. Nos três com voz, o inchaço mudou em mais de 20 níveis de 2,2% a 4,1% dos pixels, ou de 10% a 17% da parte acesa. A caixa do contorno ficou idêntica nos quatro.
- **Música.** Faixa de funk a 130 BPM, 30 s a partir de 17 s, em quadros de 720 × 720 reduzidos a 360 × 360.
  - **Tamanho.** A forma cresce em média 2,7% depois de cada bumbo (mediana de 1,8%, p90 de 3,7%).
  - **Pulso do bumbo.** Comparado na mesma janela, com e sem o pulso, e nada mais diferente: o miolo, até 80 px do núcleo, ficou em média de 3 a 6 níveis mais claro, com picos de 17. Em média, 1,7% dos pixels mudaram mais de 20 níveis. A luz não pisca a cada bumbo: os bumbos chegam antes de o pulso anterior atravessar.
  - **Comparado com a versão anterior.** O brilho a meia distância do núcleo sobe quase o mesmo depois de cada bumbo: 18,3 contra 19,4 níveis. O pulso compensa o núcleo, que ficou mais fraco.
  - **Inclinação.** O desvio-padrão subiu de 2,61° para 3,19°, e a faixa p2–p98 de 10,4° para 13,0°.
- **Desempenho no SwiftShader.** 9,1 quadros por segundo nos primeiros 12 s e 13,1 depois da redução de detalhes. A cena voltou depois da perda simulada do contexto WebGL. Não houve medição em GPU real.
