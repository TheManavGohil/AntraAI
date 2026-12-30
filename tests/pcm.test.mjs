import { test } from "node:test";
import assert from "node:assert/strict";
import {
  createPCMEncoder,
  pcmToBase64,
  base64ToFloatPCM,
} from "../src/voice/pcm.js";

test("microphone PCM resampling preserves time across chunks at common device rates", () => {
  for (const rate of [16000, 44100, 48000]) {
    const encode = createPCMEncoder(rate);
    const waveform = Float32Array.from(
      { length: rate },
      (_, i) => Math.sin((2 * Math.PI * 440 * i) / rate) * 0.5,
    );
    let samples = 0;
    for (let i = 0; i < waveform.length; i += 2048) {
      const pcm = encode(waveform.subarray(i, i + 2048));
      samples += pcm.length / 2;
      const decoded = base64ToFloatPCM(pcmToBase64(pcm));
      assert.ok(
        decoded.every((v) => Number.isFinite(v) && Math.abs(v) <= 0.501),
      );
    }
    assert.ok(
      Math.abs(samples - 16000) <= 1,
      `${rate} produced ${samples} samples`,
    );
  }
});
test("PCM conversion clips microphone samples and uses signed little-endian 16-bit values", () => {
  const bytes = createPCMEncoder(16000)(new Float32Array([-2, -1, 0, 1, 2, 0]));
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  assert.deepEqual(
    Array.from({ length: bytes.length / 2 }, (_, i) =>
      view.getInt16(i * 2, true),
    ),
    [-32768, -32768, 0, 32767, 32767],
  );
});
