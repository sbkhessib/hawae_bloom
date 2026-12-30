/**
 * Composes the sounds of the garden: everything is calculated here, so there
 * is no third-party recording and no licence. Needs ffmpeg for the encoding.
 *   node scripts/build-garden-sounds.cjs
 */
const { execFileSync } = require("child_process");
const fs = require("fs");
const os = require("os");
const path = require("path");

const RATE = 32000;
const OUT = path.join(__dirname, "../assets/sounds");
const TAU = Math.PI * 2;
let state = 20261230;
const random = () => {
  state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
  return state / 4294967296;
};
const between = (from, to) => from + random() * (to - from);
const track = (seconds) => new Float32Array(Math.round(seconds * RATE));

/** Adds a sound at a time; notes past the end come back at the beginning (loops). */
function add(target, at, seconds, sample) {
  const start = Math.round(at * RATE);
  const length = Math.round(seconds * RATE);
  for (let index = 0; index < length; index += 1)
    target[(start + index) % target.length] += sample(index / RATE, index / length);
}

/** Soft noise (low-pass), looping without a click. */
function wind(target, level, cut, breath) {
  let [a, b] = [0, 0];
  const seconds = target.length / RATE;
  const noise = target.map(() => 0);
  for (let pass = 0; pass < 2; pass += 1)
    for (let index = 0; index < target.length; index += 1) {
      a += (random() * 2 - 1 - a) * cut;
      b += (a - b) * cut;
      noise[index] = b;
    }
  const fade = RATE;
  for (let index = 0; index < target.length; index += 1) {
    const t = index / RATE;
    const turn = (n, phase) => Math.sin((TAU * n * t) / seconds + phase);
    const swell = 1 - breath + breath * (0.5 + 0.28 * turn(3, 0) + 0.22 * turn(7, 1.3));
    const join = Math.min(1, index / fade, (target.length - index) / fade);
    target[index] += noise[index] * level * swell * (0.35 + 0.65 * join);
  }
}

const bell = (p, attack = 0.12) => Math.min(1, p / attack) * Math.pow(1 - p, 1.6);

/** Small songs: a few whistled notes that slide. */
function bird(target, at, base, level) {
  let when = at;
  const notes = 2 + Math.floor(random() * 5);
  for (let note = 0; note < notes; note += 1) {
    const [from, to, length] = [base * between(0.85, 1.2), base * between(0.8, 1.35), between(0.06, 0.17)];
    const trill = random() < 0.35 ? between(24, 36) : 0;
    let phase = 0;
    add(target, when, length, (t, p) => {
      phase += (TAU * (from + (to - from) * p + (trill ? Math.sin(TAU * trill * t) * base * 0.06 : 0))) / RATE;
      return (Math.sin(phase) + 0.12 * Math.sin(phase * 2)) * bell(p, 0.25) * level;
    });
    when += length + between(0.03, 0.12);
  }
}

/** A plucked string, soft and round. */
function pluck(target, at, frequency, level, seconds = 3.2) {
  add(target, at, seconds, (t, p) => {
    const decay = Math.exp(-t * 1.7) * Math.min(1, t / 0.006) * (1 - p);
    return (
      (Math.sin(TAU * frequency * t) +
        0.35 * Math.sin(TAU * frequency * 2.001 * t) * Math.exp(-t * 3) +
        0.12 * Math.sin(TAU * frequency * 3.004 * t) * Math.exp(-t * 6)) *
      decay *
      level
    );
  });
}

function pad(target, at, frequency, level, seconds) {
  add(target, at, seconds, (t, p) => {
    const slow = Math.pow(Math.sin(Math.PI * p), 1.2);
    return (
      (Math.sin(TAU * frequency * t) +
        0.7 * Math.sin(TAU * frequency * 1.003 * t + 1) +
        0.18 * Math.sin(TAU * frequency * 2 * t)) *
      slow *
      level
    );
  });
}

function echo(target, delay, gain) {
  const gap = Math.round(delay * RATE);
  const source = target.slice();
  for (let index = 0; index < target.length; index += 1)
    for (let turn = 1; turn <= 3; turn += 1)
      target[(index + gap * turn) % target.length] += source[index] * Math.pow(gain, turn);
}

function save(name, samples, bitrate) {
  let peak = 0;
  for (const value of samples) peak = Math.max(peak, Math.abs(value));
  const data = Buffer.alloc(samples.length * 2);
  samples.forEach((value, index) => data.writeInt16LE(Math.round((value / peak) * 0.7 * 32767), index * 2));
  const raw = path.join(os.tmpdir(), `bloom-${name}.raw`);
  fs.writeFileSync(raw, data);
  execFileSync("ffmpeg", [
    "-y",
    "-loglevel",
    "error",
    "-f",
    "s16le",
    "-ar",
    String(RATE),
    "-ac",
    "1",
    "-i",
    raw,
    "-c:a",
    "aac",
    "-b:a",
    bitrate,
    "-map_metadata",
    "-1",
    path.join(OUT, `${name}.m4a`),
  ]);
  fs.unlinkSync(raw);
}

fs.mkdirSync(OUT, { recursive: true });

// Day: light wind in the leaves, three kinds of birds, the stream far away.
const day = track(36);
wind(day, 5, 0.055, 0.6);
wind(day, 0.5, 0.32, 0.2);
for (let at = 0.8; at < 35; at += between(0.9, 2.8))
  bird(day, at, [2300, 3100, 4200][Math.floor(random() * 3)], between(0.03, 0.085));
save("day", day, "56k");

// Night: crickets and a slower wind.
const night = track(30);
wind(night, 5, 0.035, 0.6);
for (const [pitch, rhythm, level] of [
  [4300, 1.02, 0.03],
  [3750, 1.37, 0.022],
])
  for (let at = random(); at < 29; at += rhythm)
    for (let pulse = 0; pulse < 3; pulse += 1)
      add(night, at + pulse * 0.055, 0.04, (t, p) => Math.sin(TAU * pitch * t) * Math.sin(Math.PI * p) * level);
save("night", night, "48k");

// Music: a slow five-note melody over long chords, composed for the garden.
const music = track(64);
const chords = [
  [146.83, 220, 293.66],
  [130.81, 196, 293.66],
  [116.54, 174.61, 261.63],
  [130.81, 196, 261.63],
];
const scale = [293.66, 349.23, 392, 440, 523.25, 587.33, 698.46];
for (let bar = 0; bar < 8; bar += 1) {
  const chord = chords[bar % 4];
  chord.forEach((frequency, index) => pad(music, bar * 8, frequency, 0.055 - index * 0.01, 10.5));
  let step = 2 + Math.floor(random() * 3);
  for (const beat of [0, 1.5, 3, 4, 5.5, 7]) {
    if (random() < 0.24) continue;
    step = Math.max(0, Math.min(scale.length - 1, step + Math.floor(random() * 3) - 1));
    pluck(music, bar * 8 + beat, scale[step], between(0.1, 0.16));
    if (random() < 0.22) pluck(music, bar * 8 + beat + 0.12, scale[step] * 1.5, 0.05);
  }
  pluck(music, bar * 8, chord[0], 0.13, 5);
}
echo(music, 0.46, 0.34);
save("music", music, "72k");

// Placing an object: a soft knock and a leaf.
const place = track(0.5);
add(place, 0, 0.22, (t, p) => Math.sin(TAU * (190 - 90 * p) * t) * Math.pow(1 - p, 2.4) * 0.8);
add(place, 0.03, 0.2, (_, p) => (random() * 2 - 1) * Math.pow(1 - p, 3) * 0.12);
pluck(place, 0.05, 587.33, 0.18, 0.44);
save("place", place, "64k");

// A new object: four rising notes.
const reward = track(2.4);
[440, 587.33, 698.46, 880].forEach((frequency, index) => pluck(reward, index * 0.13, frequency, 0.3, 1.8));
save("reward", reward, "64k");
