// AudioWorkletGlobalScope. One 20 ms mono window every 10 ms. When all six
// windows are in flight, skip data instead of allocating more on this thread.
class VoiceCapture extends AudioWorkletProcessor {
  constructor() {
    super()
    this.hop = Math.round(sampleRate * 0.01)
    this.buffer = new Float32Array(this.hop * 2)
    this.index = 0
    this.pool = Array.from({ length: 6 }, () => new Float32Array(this.buffer.length))
    this.port.onmessage = ({ data }) => {
      if (!data) {
        this.closed = true
        this.worker?.close()
        return
      }
      this.worker = data
      this.worker.onmessage = ({ data: samples }) => this.pool.push(samples)
    }
  }

  process(inputs) {
    if (this.closed) return false
    const channel = inputs[0][0]
    if (!channel) return true
    for (let i = 0; i < channel.length; i++) {
      this.buffer[this.index++] = channel[i]
      if (this.index === this.buffer.length) {
        if (this.worker && this.pool.length) {
          const samples = this.pool.pop()
          samples.set(this.buffer)
          const time = (currentFrame + i + 1 - this.hop) / sampleRate
          this.worker.postMessage({ time, samples }, [samples.buffer])
        }
        this.buffer.copyWithin(0, this.hop)
        this.index = this.hop
      }
    }
    // Sink with no outputs. Keep pulling until explicit detach.
    return true
  }
}

registerProcessor('voice-capture', VoiceCapture)
