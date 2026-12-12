# Verificação do áudio

Execute na raiz do projeto com Node 24. Para repetir os dois testes que decodificam o MP3 e sintetizam falas, use FFmpeg com o filtro `flite`. Sem essas dependências, o relatório indica os testes ignorados.

```sh
node --experimental-strip-types --test tests/dsp.test.ts tests/motion.test.ts
```

## Do MP3 ao início da onda

O teste decodifica `public/pulso.mp3` a 48 kHz e tira a média dos dois canais, como no navegador. Compara os tempos dos bumbos programados em `tools/demo.py` com o mapa de ataques de `analyzeFile`. Depois chama `FileMotion.sample` em intervalos fixos, com o ajuste de sincronia em zero, e marca o primeiro quadro em que a intensidade da onda fica positiva. O máximo de deslocamento ocorre cerca de 65 ms mais tarde.

Foram detectados os **42 bumbos** de Pulso. Os tempos estimados ficaram entre −0,07 e +1,70 ms em relação à partitura, com média de +0,30 ms. A tabela inclui a espera pelo próximo quadro. Em cada simulação houve 42 ondas, nenhuma perda e nenhuma duplicação.

| Quadros por segundo | Atraso mínimo | Atraso médio | Atraso máximo |
| ---: | ---: | ---: | ---: |
| 30 | 2,14 ms | 16,61 ms | 33,10 ms |
| 60 | 0,95 ms | 9,07 ms | 16,43 ms |
| 120 | 0,95 ms | 4,71 ms | 8,10 ms |

Os números medem a análise e a resposta matemática do efeito em um relógio simulado. O tempo real de apresentação depende também da saída de áudio, do navegador e da tela. A faixa de demonstração serviu para calibrar os limiares. A precisão pode variar em outros gêneros e gravações.

## Outros sinais

- Cinco segundos de silêncio mantiveram as curvas de energia zeradas. Uma nota de 55 Hz por quatro segundos produziu um único ataque e manteve pressão durante a sustentação.
- A sequência sintética passou de 120 a 150 BPM, com uma síncope, 16 bumbos e 16 ataques agudos no contratempo. Com a voz em outra faixa, o detector produziu os 16 impactos e 16 acentos esperados. Os atrasos médios do primeiro quadro foram 15,81 ms a 30 e 60 fps e 8,00 ms a 120 fps. As fases dessa sequência coincidem em vários quadros.
- Na lacuna entre pulsos regulares, a grade rítmica gerou um acento leve quando havia melodia e nenhum durante a pausa. Somente ataques graves observados podem disparar a onda.
- As vozes de síntese `slt`, `kal` e `rms` do FFmpeg abriram e fecharam o detector de fala sem gerar bumbos. A faixa dedicada usa a energia da voz. O detector musical pode confundir instrumentos ou vozes em gravações já mixadas.
- As bandas mantiveram valores finitos entre zero e um a 8, 22,05, 44,1, 48 e 96 kHz.

## Microfone

A simulação de captura variou o início de um tom de 150 Hz em 120 posições dentro do salto de 10 ms. A primeira janela com fala ficou disponível, em média, 5,38 ms após o início do tom. O máximo foi de 10,33 ms. O teste mede a espera pelas amostras do detector. Ficam fora da medição o dispositivo físico, as filas do navegador e a tela. Também foram verificados remoção de componente contínua, adaptação ao ruído de fundo, retenção de 70 ms e reinício do detector.
