// Falas gravadas da Lúcia 2.0 (voz Leda do Gemini, em pt-BR), trazidas do projeto AI-particulas.
// Só entram as falas que fazem sentido neste holograma. Cada palavra tem o instante em que começa (s).
// Os MP3 ficam em public/lucia/. Para gravar falas novas, use tools/vozes/gen.py do AI-particulas.
export type Line = { id: string; url: string; text: string; words: [string, number][] }

export const lines: Line[] = [
  {
    id: 'oi',
    url: import.meta.env.BASE_URL + 'lucia/oi.mp3',
    text: 'Oi, tudo bem? Que bom te ver aqui.',
    words: [
      ['Oi,', 0.082], ['tudo', 0.906], ['bem?', 1.17], ['Que', 1.632], ['bom', 1.835], ['te', 2.074],
      ['ver', 2.209], ['aqui.', 2.389],
    ],
  },
  {
    id: 'luz',
    url: import.meta.env.BASE_URL + 'lucia/luz.mp3',
    text: 'Eu sou feita de milhares de partículas, e cada palavra que eu digo vira luz.',
    words: [
      ['Eu', 0.17], ['sou', 0.325], ['feita', 0.555], ['de', 0.925], ['milhares', 1.105], ['de', 1.695],
      ['partículas,', 1.805], ['e', 2.985], ['cada', 3.125], ['palavra', 3.485], ['que', 4.045],
      ['eu', 4.145], ['digo', 4.235], ['vira', 5.015], ['luz.', 5.325],
    ],
  },
  {
    id: 'respira',
    url: import.meta.env.BASE_URL + 'lucia/respira.mp3',
    text: 'Respira comigo, bem devagar, tudo no seu tempo.',
    words: [
      ['Respira', 0.35], ['comigo,', 0.855], ['bem', 2.005], ['devagar,', 2.325], ['tudo', 3.545],
      ['no', 3.935], ['seu', 4.115], ['tempo.', 4.325],
    ],
  },
  {
    id: 'aqui',
    url: import.meta.env.BASE_URL + 'lucia/aqui.mp3',
    text: 'Eu tô aqui sempre que você precisar, tá bom?',
    words: [
      ['Eu', 0.2], ['tô', 0.335], ['aqui', 0.465], ['sempre', 0.825], ['que', 1.185], ['você', 1.265],
      ['precisar,', 1.515], ['tá', 2.035], ['bom?', 2.115],
    ],
  },
  {
    id: 'tchau',
    url: import.meta.env.BASE_URL + 'lucia/tchau.mp3',
    text: 'Foi muito bom conversar com você, até mais!',
    words: [
      ['Foi', 0.15], ['muito', 0.285], ['bom', 0.675], ['conversar', 0.895], ['com', 1.375],
      ['você,', 1.455], ['até', 2.055], ['mais!', 2.305],
    ],
  },
]

// Uma fala depois da outra, com uma pausa entre elas, vira uma única faixa de voz. Assim a análise,
// a sincronia, a busca e a pausa são as mesmas de um arquivo de voz aberto pela pessoa.
export const gap = 0.8
export type Cue = { start: number; end: number; words: [string, number][] }
export type Script = { file: File; cues: Cue[] }

export async function script(signal: AbortSignal): Promise<Script> {
  const rate = 48000
  const decoder = new OfflineAudioContext(1, 1, rate)
  const buffers = await Promise.all(
    lines.map(async ({ url }) => {
      const response = await fetch(url, { signal })
      if (!response.ok) throw Error('Fala da Lúcia não encontrada: ' + url)
      return decoder.decodeAudioData(await response.arrayBuffer())
    }),
  )
  signal.throwIfAborted()
  const cues: Cue[] = []
  let length = Math.round(gap * 0.5 * rate)
  for (const b of buffers) length += b.length + Math.round(gap * rate)
  const pcm = new Float32Array(length)
  let at = Math.round(gap * 0.5 * rate)
  buffers.forEach((b, i) => {
    pcm.set(b.getChannelData(0), at)
    cues.push({ start: at / rate, end: (at + b.length) / rate, words: lines[i].words })
    at += b.length + Math.round(gap * rate)
  })
  return { file: new File([wav(pcm, rate)], 'Lucia.wav', { type: 'audio/wav' }), cues }
}

// Texto que já foi dito na fala em curso, palavra por palavra. Some meio segundo depois do fim da fala.
export function said(cues: Cue[], time: number) {
  const cue = cues.find((c) => time >= c.start && time < c.end + 0.5)
  if (!cue) return ''
  const words = cue.words.filter(([, start]) => cue.start + start <= time + 0.03).map(([word]) => word)
  return words.join(' ')
}

function wav(pcm: Float32Array, rate: number) {
  const data = new DataView(new ArrayBuffer(44 + pcm.length * 2))
  const text = (at: number, s: string) => [...s].forEach((c, i) => data.setUint8(at + i, c.charCodeAt(0)))
  text(0, 'RIFF')
  data.setUint32(4, 36 + pcm.length * 2, true)
  text(8, 'WAVE')
  text(12, 'fmt ')
  data.setUint32(16, 16, true)
  data.setUint16(20, 1, true)
  data.setUint16(22, 1, true)
  data.setUint32(24, rate, true)
  data.setUint32(28, rate * 2, true)
  data.setUint16(32, 2, true)
  data.setUint16(34, 16, true)
  text(36, 'data')
  data.setUint32(40, pcm.length * 2, true)
  for (let i = 0; i < pcm.length; i++)
    data.setInt16(44 + i * 2, Math.round(Math.max(-1, Math.min(1, pcm[i])) * 32767), true)
  return data.buffer
}
