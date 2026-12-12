# Ultron Holo

Holograma 3D interativo que reage à fala, aos graves e aos agudos. O navegador cria a geometria e processa o áudio no dispositivo. Funciona sem conta ou chave de API. A cena usa WebGL 2, inclusive em telas sensíveis ao toque.

## Experimentar

[Baixar o HTML portátil](https://github.com/davidabx-dev/Ultron-holo/raw/refs/heads/main/entrega/Ultron-Holo.html) · [Vídeo de 10 segundos](entrega/Ultron-Holo.mp4) · [Oito vistas e reações ao áudio](entrega/Vistas.png) · [Pacote ZIP](https://github.com/davidabx-dev/Ultron-holo/raw/refs/heads/main/entrega/Ultron-Holo.zip)

Abra o arquivo baixado `Ultron-Holo.html` em um navegador atual com WebGL 2 e pressione **Reproduzir**. O arquivo contém o código, as fontes e a trilha instrumental *Pulso* de 36 segundos. Se o navegador limitar arquivos locais, use o servidor local abaixo.

Arraste a cena para girar. O botão **Frente** dá acesso às oito câmeras. O ícone de órbita inicia ou pausa a rotação automática. **H** esconde ou mostra os controles, **F** alterna a tela cheia. Um toque na cena também restaura os controles ocultos. A câmera salva um PNG quadrado sRGB de até 3.072 × 3.072 pixels, sujeito aos limites do dispositivo.

No menu **Demonstração**, escolha uma fonte.

| Entrada | Funcionamento |
| --- | --- |
| Microfone | Pede permissão ao selecionar. A fala ilumina o núcleo. O áudio captado fica fora dos alto-falantes. Pare ou troque a fonte para liberar o microfone. Use HTTPS ou localhost. |
| Música | Abra um arquivo de áudio local, aguarde a análise e pressione Reproduzir. Os ataques de grave lançam ondas e os agudos acentuam as faíscas. |
| Voz da IA | Abra uma gravação de fala ou de síntese de voz. A análise acompanha a energia da gravação. A geração de fala fica a cargo do sistema que produz o arquivo. |
| Mix | Escolha uma música e um arquivo de voz. A reprodução começa no mesmo instante e cada faixa é analisada em separado. |

Em **Ajustes**, a sensibilidade vai de 0 a 200%. A sincronia varia de −200 a +200 ms. Um valor positivo atrasa a imagem. Com o microfone, um valor negativo usa o dado mais recente disponível. **Reduzir movimento** começa de acordo com a preferência do sistema.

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
| `src/audio/dsp.ts` e `spectrum.ts` | Envelope de fala, FFT, ataques e pulsação |
| `src/audio/capture.js`, `microphone.ts` e `analysis*.ts` | AudioWorklet, análise em Worker e alternativa com AnalyserNode |
| `tools/` | Geração da música, HTML portátil e vídeo de dez segundos |
| `tests/` | Verificações e medições reproduzíveis |

O enquadramento usa o quadrado central do lado mais curto. A deformação limita o raio a 1,032 unidades. A reserva adicional para pontos e brilho leva o raio de projeto a 1,105. A meia-extensão da câmera é 1,105 ÷ 0,76. A escala independe dos graves. Em dispositivos mais lentos, o renderizador diminui a resolução, a amostragem das mesmas superfícies, a quantidade de pontos e o brilho difuso.

## Verificar

Use Chromium e FFmpeg com o filtro flite para a bateria completa. Em sistemas que não têm o navegador em `/usr/bin/chromium`, defina a variável de ambiente `CHROMIUM` com o caminho do executável. Com `npm run dev` ativo, rode em um segundo terminal.

```sh
npm run build
npm test
npm run test:transport
npm run test:browser
npm run test:portable
npm run test:views
npm run test:render
```

Consulte [as medições de áudio](tests/audio.md) e [o relatório de verificação](tests/resultados.md). As imagens e as margens medidas ficam em `test-results/views`. O teste portátil entrega o conteúdo do HTML em memória com o acesso à rede desabilitado. O teste de desempenho usa o agendador real do navegador e força uma perda e restauração do contexto gráfico.

Para gerar o vídeo silencioso com o roteiro D, execute `npm run clip` com o servidor de desenvolvimento ativo. O vídeo usa curvas simuladas de voz e oito impactos em dez segundos. No aplicativo interativo os eventos vêm do áudio. A trilha incluída em `public/pulso.mp3` pode ser regenerada com `python3 tools/demo.py` usando NumPy, SciPy e FFmpeg.

## Referências

Referências para criar um holograma azul que reage à fala, aos graves e às batidas da música.

O pacote reúne 10 imagens em PNG, 10 versões ampliadas em AVIF HDR, um painel de referência, um guia e três arquivos de prompts.

Para implementar o efeito em 3D, use o texto de `01_Prompt_3D_Audio.txt` junto com as imagens da pasta `PNG`. As vistas 01 a 08 orientam a câmera. As imagens 09 e 10 mostram a resposta à voz e à batida.

As referências estão em [davidabx-dev/Ultron-holo](https://github.com/davidabx-dev/Ultron-holo), revisão `289f27f26bcd5ea7366aaba009185e3dd4502b93`. O modelo foi construído por aproximação visual das vistas em PNG. Nenhuma imagem de referência entra na renderização.
