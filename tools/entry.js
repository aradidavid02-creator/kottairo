import * as tf from './tf.js';
import { outputToNotesPoly, noteFramesToTime } from '@spotify/basic-pitch/esm/toMidi.js';
import json from '@spotify/basic-pitch/model/model.json';
import bin from '@spotify/basic-pitch/model/group1-shard1of1.bin';
let model;
const WIN = 22050 * 2 - 256, HOP = WIN - 30 * 256, PRE = 15 * 256;
async function boot() {
  if (model) return model;
  for (const b of ['webgl', 'cpu']) { try { if (await tf.setBackend(b)) { await tf.ready(); model = await tf.loadGraphModel({ load: async () => ({ modelTopology: json.modelTopology, weightSpecs: json.weightsManifest[0].weights, weightData: bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength), format: json.format, generatedBy: json.generatedBy, convertedBy: json.convertedBy }) }); break; } } catch (e) { model = null; if (b === 'cpu') throw e; } }
  return model;
}
/* x: 22050 Hz mono; visszaad: frames, onsets (képkocka × 88) */
export async function analyze(x, progress, stopped) {
  const m = await boot(), frames = [], onsets = [], total = Math.floor(x.length * 86 / 22050), n = Math.ceil((x.length + PRE) / HOP);
  for (let i = 0; i < n && frames.length < total; i++) {
    if (stopped && stopped()) return null;
    progress && progress(i / n);
    const w = new Float32Array(WIN), s = i * HOP - PRE; for (let j = Math.max(0, -s); j < WIN && s + j < x.length; j++) w[j] = x[s + j];
    const t = tf.tensor3d(w, [1, WIN, 1]), out = m.execute(t, ['Identity_1', 'Identity_2']);
    const [f, o] = await Promise.all(out.map(q => q.array())); t.dispose(); out.forEach(q => q.dispose());
    for (let k = 15; k < f[0].length - 15 && frames.length < total; k++) { frames.push(f[0][k]); onsets.push(o[0][k]); }
    await new Promise(r => setTimeout(r));
  }
  return { frames, onsets, backend: tf.getBackend() };
}
export function notes(a, onset, frame, min = 6) {
  return noteFramesToTime(outputToNotesPoly(a.frames.map(r => r.slice()), a.onsets.map(r => r.slice()), onset, frame, min)).map(n => ({ t: n.startTimeSeconds, d: n.durationSeconds, n: n.pitchMidi, a: n.amplitude }));
}
