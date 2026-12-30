// Keep microphone capture off the UI thread. Output is silent; remote audio is separate.
class PCMCapture extends AudioWorkletProcessor {
  constructor() {
    super();
    this.samples = new Float32Array(2048);
    this.offset = 0;
  }
  process(inputs, outputs) {
    for (const channel of outputs[0] || []) channel.fill(0);
    const input = inputs[0]?.[0];
    if (input)
      for (const value of input) {
        this.samples[this.offset++] = value;
        if (this.offset === this.samples.length) {
          this.port.postMessage(this.samples, [this.samples.buffer]);
          this.samples = new Float32Array(2048);
          this.offset = 0;
        }
      }
    return true;
  }
}
registerProcessor("pcm-capture", PCMCapture);
