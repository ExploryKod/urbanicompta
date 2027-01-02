/**
 * Makes the game's sounds out of Kenney's packs (`assets-src/audio/kenney_<pack>.zip`, which are not in the repository): those SoundCatalog.js names and no other, as MP3, which every browser reads, and at one
 * loudness, so that the catalog's volumes mean the same for all. Needs `ffmpeg` and `unzip`. Run it after a file was changed in the catalog: `node scripts/audio/makeSounds.mjs`.
 */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { basename } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SOUNDS, packOf } from '../../src/shared/sound-catalog/SoundCatalog.js';

const root = fileURLToPath(new URL('../../', import.meta.url));
const OUT = `${root}public/resources/sounds/kenney/`;
/** The loudest twentieth of a second of every sound is brought to this level, in decibels, unless its peak would go over the second figure. */
const LOUDNESS = -14;
const PEAK = -1.5;
const RATE = 44100;

const ffmpeg = (args, input) => execFileSync('ffmpeg', ['-v', 'error', ...args], { input, maxBuffer: 1 << 28 });
const decibels = (amplitude) => 20 * Math.log10(amplitude);

function gainOf(ogg) {
  const raw = ffmpeg(['-i', 'pipe:0', '-ac', '1', '-ar', String(RATE), '-f', 'f32le', 'pipe:1'], ogg);
  const samples = new Float32Array(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length));
  const length = Math.round(RATE / 20);
  let [loudest, peak] = [0, 0];
  for (let start = 0; start < samples.length; start += length / 2) {
    const part = samples.subarray(start, start + length);
    loudest = Math.max(loudest, Math.sqrt(part.reduce((sum, value) => sum + value * value, 0) / length));
    peak = part.reduce((most, value) => Math.max(most, Math.abs(value)), peak);
  }
  return Math.min(LOUDNESS - decibels(loudest), PEAK - decibels(peak));
}

mkdirSync(OUT, { recursive: true });
const wanted = new Set();
for (const file of new Set(Object.values(SOUNDS).flatMap(({ files }) => files))) {
  const from = packOf(file);
  if (from === null) continue;
  const archive = `${root}assets-src/audio/kenney_${from.pack}.zip`;
  if (!existsSync(archive)) throw new Error(`[sounds] the pack ${archive} is missing`);
  const ogg = execFileSync('unzip', ['-p', archive, `Audio/${from.name}.ogg`], { maxBuffer: 1 << 28 });
  ffmpeg(['-y', '-i', 'pipe:0', '-map_metadata', '-1', '-af', `volume=${gainOf(ogg).toFixed(2)}dB`, '-b:a', '96k', `${OUT}${basename(file)}`], ogg);
  wanted.add(basename(file));
}
// This folder holds only what is made here: what the catalog no longer names goes.
for (const name of readdirSync(OUT)) if (!wanted.has(name)) rmSync(OUT + name);
console.log(`${wanted.size} sounds made in ${OUT}`);
