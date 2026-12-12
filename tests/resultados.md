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
