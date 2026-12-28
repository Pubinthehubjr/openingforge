// Makes the app's sounds in assets/sounds from scratch: short knocks and notes built from sine waves and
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

/** A knock on wood: a few low tones that die away fast, and a softened click at the start. */
function knock(at, pitch, loud) {
  let soft = 0;
  return (t) => {
    const s = t - at;
    if (s < 0) return 0;
    soft += (noise() - soft) * 0.25;
    const body = [[1, 1, 38], [2.7, 0.45, 60], [4.9, 0.2, 95]].reduce(
      (sum, [k, level, fade]) => sum + level * Math.sin(2 * Math.PI * pitch * k * s) * Math.exp(-fade * s),
      0,
    );
    return loud * Math.min(1, s / 0.001) * (body * 0.6 + soft * Math.exp(-220 * s));
  };
}

/** A soft bell-like note. */
const note = (at, pitch, loud, fade) => (t) => {
  const s = t - at;
  if (s < 0) return 0;
  const wave = Math.sin(2 * Math.PI * pitch * s) + 0.25 * Math.sin(4 * Math.PI * pitch * s) * Math.exp(-fade * s);
  return loud * Math.min(1, s / 0.004) * wave * Math.exp(-fade * s);
};

const SOUNDS = {
  move: [0.16, [knock(0, 210, 0.75)]],
  capture: [0.22, [knock(0, 300, 0.7), knock(0.045, 185, 0.85)]],
  check: [0.34, [knock(0, 230, 0.6), note(0.03, 880, 0.22, 14)]],
  wrong: [0.32, [note(0, 185, 0.4, 13), note(0.09, 139, 0.45, 13)]],
  done: [0.7, [note(0, 523.25, 0.24, 8), note(0.1, 659.25, 0.24, 8), note(0.2, 783.99, 0.28, 7)]],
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
