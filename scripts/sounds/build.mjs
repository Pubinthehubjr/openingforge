// Makes the app's sounds in assets/sounds from scratch: soft clicks built from sine waves and smoothed
// noise. Nothing is recorded or copied, so they are ours, under the app's own licence.
//
//   node scripts/sounds/build.mjs
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const out = fileURLToPath(new URL('../../assets/sounds', import.meta.url));
const RATE = 44100;

/** The same "random" noise every time, so building again gives the same files. */
let seed = 7;
const noise = () => ((seed = (seed * 16807) % 2147483647) / 2147483647) * 2 - 1;

/**
 * A soft click: a short tone and a touch of noise, both without the bright, harsh top end. `pitch` is how
 * high it sounds, `fade` how quickly it is gone.
 */
function click(at, pitch, loud, fade = 90) {
  let a = 0;
  let b = 0;
  return (t) => {
    const s = t - at;
    if (s < 0) return 0;
    // Smoothed twice, which leaves only the dull part of the noise.
    a += (noise() - a) * 0.12;
    b += (a - b) * 0.12;
    const tone = Math.sin(2 * Math.PI * pitch * s) + 0.3 * Math.sin(2 * Math.PI * pitch * 1.6 * s) * Math.exp(-fade * s);
    return loud * Math.min(1, s / 0.002) * (tone * Math.exp(-fade * s) + 1.5 * b * Math.exp(-2.5 * fade * s));
  };
}

const SOUNDS = {
  move: [0.09, [click(0, 520, 0.26)]],
  capture: [0.11, [click(0, 390, 0.36, 75)]],
  castle: [0.2, [click(0, 520, 0.24), click(0.1, 520, 0.26)]],
  check: [0.11, [click(0, 700, 0.27, 75)]],
  wrong: [0.16, [click(0, 210, 0.36, 45)]],
  done: [0.24, [click(0, 520, 0.2), click(0.11, 690, 0.22, 60)]],
};

for (const [name, [seconds, parts]] of Object.entries(SOUNDS)) {
  const n = Math.round(seconds * RATE);
  const data = Buffer.alloc(44 + n * 2);
  data.write('RIFF', 0);
  data.writeUInt32LE(36 + n * 2, 4);
  data.write('WAVEfmt ', 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(RATE, 24);
  data.writeUInt32LE(RATE * 2, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write('data', 36);
  data.writeUInt32LE(n * 2, 40);
  let peak = 0;
  for (let i = 0; i < n; i++) {
    const t = i / RATE;
    // Fades out over the last 10 ms, so it never ends with a click.
    const v = parts.reduce((sum, f) => sum + f(t), 0) * Math.min(1, (seconds - t) / 0.01);
    peak = Math.max(peak, Math.abs(v));
    data.writeInt16LE(Math.round(Math.max(-1, Math.min(1, v)) * 32767), 44 + i * 2);
  }
  writeFileSync(join(out, `${name}.wav`), data);
  console.log(`${name}.wav: ${data.length} bytes, peak ${peak.toFixed(2)}`);
}
