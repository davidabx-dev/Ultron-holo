# Ultron Holo

Holograma 3D interativo que reage à fala, aos graves e aos agudos. Abre com a **Lúcia**, que fala cinco frases gravadas, com legenda. O navegador cria a geometria e processa o áudio no dispositivo. Funciona sem conta ou chave de API. A cena usa WebGL 2, inclusive em telas sensíveis ao toque.

## Experimentar

[Baixar o HTML portátil](https://github.com/davidabx-dev/Ultron-holo/raw/refs/heads/main/entrega/Ultron-Holo.html) · [Vídeo de 10 segundos](entrega/Ultron-Holo.mp4) · [Oito vistas e reações ao áudio](entrega/Vistas.png) · [Pacote ZIP](https://github.com/davidabx-dev/Ultron-holo/raw/refs/heads/main/entrega/Ultron-Holo.zip)

O vídeo, as vistas e o ZIP mostram a versão anterior, sem a Lúcia e sem o movimento de repouso novo. O HTML portátil está atualizado.

Abra o arquivo baixado `Ultron-Holo.html` em um navegador atual com WebGL 2 e pressione **Reproduzir**. O arquivo contém o código, as fontes, as cinco falas da Lúcia e a trilha instrumental *Pulso* de 36 segundos. Se o navegador limitar arquivos locais, use o servidor local abaixo.

Arraste a cena para girar. O botão **Frente** dá acesso às oito câmeras. O ícone de órbita inicia ou pausa a rotação automática. **H** esconde ou mostra os controles, **F** alterna a tela cheia. Um toque na cena também restaura os controles ocultos. A câmera salva um PNG quadrado sRGB de até 3.072 × 3.072 pixels, sujeito aos limites do dispositivo.

O menu de fonte começa em **Lúcia**. **Demonstração** toca a trilha *Pulso*. As outras fontes estão na tabela.

| Entrada | Funcionamento |
| --- | --- |
| Lúcia | Toca cinco falas gravadas em português, com legenda palavra por palavra. A voz acende o núcleo, e cada sílaba solta um pulso de luz que corre pelos fios até as dobras. A forma quase não se dobra com a voz. |
| Microfone | Pede permissão ao selecionar. A fala ilumina o núcleo. O áudio captado fica fora dos alto-falantes. Pare ou troque a fonte para liberar o microfone. Use HTTPS ou localhost. |
| Música | Abra um arquivo de áudio local, aguarde a análise e pressione Reproduzir. Os ataques de grave lançam ondas e os agudos acentuam as faíscas. |
| Voz da IA | Abra uma gravação de fala ou de síntese de voz. A análise acompanha a energia da gravação. A geração de fala fica a cargo do sistema que produz o arquivo. |
| Mix | Escolha uma música e um arquivo de voz. A reprodução começa no mesmo instante e cada faixa é analisada em separado. |

Em **Ajustes**, a sensibilidade vai de 0 a 200%. A sincronia varia de −200 a +200 ms. Um valor positivo atrasa a imagem. **Movimento em repouso** vai de 0% (a forma se mexe como na versão anterior) a 200%; o padrão é 100%. Com o microfone, um valor negativo usa o dado mais recente disponível. **Reduzir movimento** começa de acordo com a preferência do sistema.

Arquivos são decodificados inteiros em memória e pré-analisados. Prefira faixas curtas em celulares com pouca memória. Os formatos disponíveis dependem dos codecs do navegador. Em uma música já mixada, a detecção de ataques é uma estimativa. As funções de voz dedicada usam a faixa adicional.

## Executar a partir do código

Use Node.js 24 e npm. Na pasta do projeto, rode os comandos abaixo.

```sh
npm ci
npm run dev
```

Abra [localhost na porta 3000](http://localhost:3000/). Para gerar o aplicativo estático completo e o HTML portátil, rode `npm run build`. Para testar a compilação, feche o servidor de desenvolvimento e execute `npm run preview`.

## Arquivos principais

| Caminho | Conteúdo |
| --- | --- |
| `src/main.ts`, `index.html`, `src/style.css` | Controles, arquivos, comandos de toque, tela cheia e ciclo de animação |
| `src/scene/shape.ts` e `filaments.ts` | Superfície 3D, dobras, fios e caminhos determinísticos das partículas |
| `src/scene/shaders.ts` e `hologram.ts` | Luz em GLSL, órbita, escala, qualidade adaptativa e exportação |
| `src/audio/engine.ts` e `motion.ts` | Reprodução, mixagem, sincronização e movimento |
| `src/audio/lucia.ts` e `public/lucia/` | Falas da Lúcia: cinco MP3, o texto, o tempo de cada palavra para a legenda e a montagem numa só faixa de voz |
| `src/audio/dsp.ts` e `spectrum.ts` | Envelope de fala, FFT, ataques e pulsação |
| `src/audio/capture.js`, `microphone.ts` e `analysis*.ts` | AudioWorklet, análise em Worker e alternativa com AnalyserNode |
| `tools/` | Geração da música, HTML portátil e vídeo de dez segundos |
| `tests/` | Verificações e medições reproduzíveis |

O enquadramento usa o quadrado central do lado mais curto. A deformação, já com o movimento de repouso, limita o raio a 1,032 unidades. A reserva adicional para pontos e brilho leva o raio de projeto a 1,105. A meia-extensão da câmera é 1,105 ÷ 0,76. A escala independe dos graves. Em dispositivos mais lentos, o renderizador diminui a resolução, a amostragem das mesmas superfícies, a quantidade de pontos e o brilho difuso.

## Movimento, voz e núcleo

A forma são **membranas**: duas superfícies 3D dobradas, desenhadas como malha. A luz é mais forte onde a superfície fica de lado para a câmera (brilho de borda, o efeito *fresnel*). Por cima vêm veias de ruído, os fios que saem do núcleo e as partículas. Não é um sistema de partículas: as partículas são só a poeira em volta.

**Repouso.** Sem som, a forma não fica parada:

- respira a cada 4 s, encolhendo até 2,2% e voltando;
- balança devagar no plano da tela, até 4°;
- tem uma ondulação de três lobos que gira em volta do núcleo;
- recebe um batimento duplo do núcleo a cada 2,6 s, que sai como luz pelas membranas.

O balanço gira em volta do eixo da câmera, e a respiração e a ondulação só puxam para dentro. Assim a silhueta nunca passa da de repouso, em qualquer vista. Um balanço em volta do eixo vertical trazia a profundidade da forma para a largura da tela: num celular em pé, o brilho chegava a 11,5% da borda.

O batimento cede quando há voz ou grave. Os valores acima são do padrão, 100% em **Movimento em repouso**. O controle muda a amplitude e a velocidade juntas: em 0% não há respiração, balanço, ondulação nem batimento, e a velocidade volta à da versão anterior. **Reduzir movimento** deixa tudo isso em 25%.

**Voz.** A voz quase não dobra a membrana: a dobra caiu de 0,026 para 0,004 por unidade de voz. Em troca, o núcleo acende e solta raios finos enquanto há fala.

Numa fala, a voz fica perto do máximo quase o tempo todo. O que marca cada sílaba é a subida da voz. Cada subida vira um pulso guardado num histórico de 0,7 s, numa textura de 64 posições. Os shaders leem esse histórico pela distância ao núcleo, e assim o pulso corre do núcleo até as bainhas, acendendo só veias, dobras e fios. A superfície continua escura. A imagem de referência da voz (09) mostra o mesmo: núcleo aceso e luz pelas veias.

**Falas da Lúcia.** Vêm do projeto AI-particulas, na versão Lúcia 2.0: Leda, uma voz pronta do Gemini (modelo `gemini-2.5-flash-preview-tts`). Não é cópia nem clone de voz de ninguém.

O tempo de cada palavra vem de um alinhamento com outra voz sintética. Num teste com gabarito, o erro médio desse alinhamento foi de 9 ms. Ficaram só as cinco falas que servem para este projeto. Falas novas precisam ser geradas lá, com uma chave própria da API do Gemini, e copiadas para `public/lucia/` com o texto e os tempos em `src/audio/lucia.ts`.

## Verificar

Use Chromium e FFmpeg com o filtro flite para a bateria completa. Em sistemas que não têm o navegador em `/usr/bin/chromium`, defina a variável de ambiente `CHROMIUM` com o caminho do executável. Com `npm run dev` ativo, rode em um segundo terminal.

```sh
npm run build
npm test
npm run test:transport
npm run test:browser
npm run test:portable
npm run test:views
npm run test:margins
npm run test:render
```

O teste de interface começa pela Lúcia: espera as falas carregarem, toca e confere a legenda. Depois troca para a **Demonstração** e segue o roteiro anterior. Consulte [as medições de áudio](tests/audio.md) e [o relatório de verificação](tests/resultados.md). As imagens e as margens medidas ficam em `test-results/views`. O teste de margens no tempo desenha a fala inteira da Lúcia e mais 8 s de repouso, com Movimento em repouso em 100% e 200%, e exige 12% de preto em cada borda em todos os quadros medidos. O teste portátil entrega o conteúdo do HTML em memória com o acesso à rede desabilitado. O teste de desempenho usa o agendador real do navegador e força uma perda e restauração do contexto gráfico.

Para gerar o vídeo silencioso com o roteiro D, execute `npm run clip` com o servidor de desenvolvimento ativo. O vídeo usa curvas simuladas de voz e oito impactos em dez segundos. No aplicativo interativo os eventos vêm do áudio. A trilha incluída em `public/pulso.mp3` pode ser regenerada com `python3 tools/demo.py` usando NumPy, SciPy e FFmpeg.

## Referências

Referências para criar um holograma azul que reage à fala, aos graves e às batidas da música.

O pacote reúne 10 imagens em PNG, 10 versões ampliadas em AVIF HDR, um painel de referência, um guia e três arquivos de prompts.

Para implementar o efeito em 3D, use o texto de `01_Prompt_3D_Audio.txt` junto com as imagens da pasta `PNG`. As vistas 01 a 08 orientam a câmera. As imagens 09 e 10 mostram a resposta à voz e à batida.

As referências estão em [davidabx-dev/Ultron-holo](https://github.com/davidabx-dev/Ultron-holo), revisão `289f27f26bcd5ea7366aaba009185e3dd4502b93`. O modelo foi construído por aproximação visual das vistas em PNG. Nenhuma imagem de referência entra na renderização.
