// node examples/verify-sync/create.mjs ./sync-demo
// Public synthetic fixtures only. Generates no speech and needs no third-party packages.
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

const root = resolve(process.argv[2] ?? "sync-demo");
mkdirSync(root);
const rate = 48000,
  count = rate * 15;
let seed = 4303;
function noise(n = count) {
  return Int16Array.from({ length: n }, () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.round((seed / 2 ** 32 - 0.5) * 28000);
  });
}
function write(name, pcm) {
  const header = Buffer.alloc(44);
  header.write("RIFF");
  header.writeUInt32LE(36 + pcm.byteLength, 4);
  header.write("WAVEfmt ", 8);
  header.writeUInt32LE(16, 16);
  header.writeUInt16LE(1, 20);
  header.writeUInt16LE(1, 22);
  header.writeUInt32LE(rate, 24);
  header.writeUInt32LE(rate * 2, 28);
  header.writeUInt16LE(2, 32);
  header.writeUInt16LE(16, 34);
  header.write("data", 36);
  header.writeUInt32LE(pcm.byteLength, 40);
  const data = Buffer.alloc(pcm.byteLength);
  for (let i = 0; i < pcm.length; i++) data.writeInt16LE(pcm[i], i * 2);
  const file = name + ".wav";
  writeFileSync(join(root, file), Buffer.concat([header, data]), { flag: "wx" });
  return file;
}
const audio = { A: noise(), B: noise(), C: noise() };
const save = (all, prefix) =>
  Object.fromEntries(Object.entries(all).map(([id, pcm]) => [id, write(prefix + id, pcm)]));
const tracks = save(audio, "mic-");
const cuts = [
  ["A", 0],
  ["B", 6],
  ["C", 3],
  ["B", 9],
  ["A", 12],
].map(([track, t], i) => ({
  id: "take-" + (i + 1),
  programSamples: [i * 3 * rate, (i + 1) * 3 * rate],
  track,
  sourceSamples: [t * rate, (t + 3) * rate],
  audioLeadSamples: i === 1 ? 960 : 0,
  lockedByEditor: true,
}));
function assemble(sources) {
  const program = new Int16Array(count);
  for (const cut of cuts) {
    const [a, b] = cut.sourceSamples,
      lead = cut.audioLeadSamples;
    program.set(sources[cut.track].subarray(a + lead, b + lead), cut.programSamples[0]);
  }
  return program;
}
const clean = assemble(audio);
function example(name, program, refs = tracks) {
  const plan = {
    version: 1,
    sampleRate: rate,
    toleranceSamples: 960,
    searchSamples: 5760,
    cuts,
    tracks: refs,
    export: write(name, program),
  };
  writeFileSync(join(root, name + ".json"), JSON.stringify(plan, null, 2) + "\n", { flag: "wx" });
}
example("clean", clean);
const delayed = clean.slice();
delayed.set(audio.C.subarray(3 * rate - 3840, 6 * rate - 3840), 6 * rate);
example("late", delayed);
const swapped = clean.slice();
swapped.set(audio.A.subarray(9 * rate, 12 * rate), 9 * rate);
example("wrong-mic", swapped);
const handoff = delayed.slice();
handoff.set(swapped.subarray(9 * rate, 12 * rate), 9 * rate);
handoff.fill(0, 12 * rate, 15 * rate);
example("handoff", handoff);
const short = clean.slice();
short.set(audio.A.subarray(3 * rate, 3 * rate + 480), 6 * rate);
example("short", short);
example("silence", clean.slice().fill(0, 6 * rate, 9 * rate));
example("duplicate", clean, { ...tracks, D: tracks.C });
const common = noise();
const shared = Object.fromEntries(
  Object.entries(audio).map(([id, pcm]) => [
    id,
    pcm.map((value, i) => Math.round(Math.sqrt(0.99) * common[i] + 0.1 * value)),
  ]),
);
example("bleed", assemble(shared), save(shared, "bleed-"));
const clap = noise(2400).map((x, i) => Math.round(x * Math.exp(-i / 1600)));
const applause = { ...audio, C: audio.C.map((_, i) => clap[i % clap.length]) };
example("applause", assemble(applause), { ...tracks, C: write("claps", applause.C) });
console.log("Created local sync plans in " + root);
