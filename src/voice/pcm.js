export function createPCMEncoder(inputRate, targetRate = 16000) {
  let remaining = new Float32Array(0),
    position = 0;
  const step = inputRate / targetRate;
  return (input) => {
    const samples = new Float32Array(remaining.length + input.length);
    samples.set(remaining);
    samples.set(input, remaining.length);
    const bytes = new Uint8Array(Math.ceil(samples.length / step) * 2 + 2);
    const view = new DataView(bytes.buffer);
    let count = 0;
    while (position + 1 < samples.length) {
      const at = Math.floor(position),
        fraction = position - at;
      const value = Math.max(
        -1,
        Math.min(1, samples[at] * (1 - fraction) + samples[at + 1] * fraction),
      );
      view.setInt16(
        count++ * 2,
        Math.round(value * (value < 0 ? 32768 : 32767)),
        true,
      );
      position += step;
    }
    const consumed = Math.floor(position);
    remaining = samples.slice(consumed);
    position -= consumed;
    // Preserve the resampling phase even when the next position is beyond this chunk.
    if (consumed > samples.length) position += consumed - samples.length;
    return bytes.subarray(0, count * 2);
  };
}
export function pcmToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
export function base64ToFloatPCM(data) {
  const binary = atob(data);
  const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
  const view = new DataView(bytes.buffer);
  const samples = new Float32Array(Math.floor(bytes.length / 2));
  for (let i = 0; i < samples.length; i++)
    samples[i] = view.getInt16(i * 2, true) / 32768;
  return samples;
}
