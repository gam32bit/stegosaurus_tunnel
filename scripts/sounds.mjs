// Turns voice memos into the game's sounds:  npm run sounds
//
// Put each memo in the folder for the moment it belongs to:
//   recordings/cheer/    after each wall                ("Go Dylan!", "Woo-hoo!")
//   recordings/boost/    onto the rainbow pad           ("Go go go!", "Zoooom!")
//   recordings/roar/     the creature's roars (the intro, and a happy one at the finish)
//   recordings/finish/   out of the tail                ("You did it!")
// and for the farm, whoever's best at a moo:
//   recordings/cow/  pig/  hen/  horse/  statue/  farmer/  rooster/   (the rooster is
//                        the barn's roar: it crows in the intro and at the finish. The
//                        horse is the one in the barn, and the four he races; the statue
//                        is the big tile horse at the race track)
// and for the dog, when he's the driver:
//   recordings/dog-start/   when he's picked
//   recordings/dog-end/     when he's jumped out at the finish
// and for each driver, when they're one of the other racers and he bumps into them:
//   recordings/guy-bump/  baby-bump/  boy-bump/  dog-bump/     ("Whoooa!", "Hey!")
//                        short is best: up to a second or two. Several each is better
//                        still: the game picks one at random, never the same one twice running
// (or start the file's name with the moment instead: "cheer go dylan.m4a").
//
// Each memo becomes one clip — or, if it has several takes with pauses
// between them, one clip per take. Every clip is trimmed of the silence around
// it, made mono, and leveled to the same loudness as vroom's voice clips
// (an average of -20 dB), then saved as public/sounds/<moment>-<name>.mp3.
// public/sounds/clips.json then lists every <moment>-*.mp3 there, and the game
// reads that list on its first tap. To drop a clip, delete its mp3 and run
// this again. recordings/ itself never leaves this machine (.gitignore).
//
// The drivers' lines and the farm's animals (VIDEOS, below) are cut from the phone
// videos in references/ in the same way, one clip from each. A driver has one for when
// he's picked (<name>-start.mp3) and one for when he's jumped out at the finish
// (<name>-end.mp3), and one for when he bumps into them (<name>-bump-1.mp3). boom.mp3 is for the wall that breaks to show the level he picked.
// Only the sound is kept.
//
//   node scripts/sounds.mjs [recordings-dir] [sounds-dir]   (defaults: recordings public/sounds)
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ANIMALS = ['cow', 'pig', 'hen', 'horse', 'statue', 'farmer', 'rooster'];
const GROUPS = ['cheer', 'boost', 'roar', 'finish', ...ANIMALS, 'dog-start', 'dog-end', 'guy-bump', 'baby-bump', 'boy-bump', 'dog-bump'];
const VIDEOS = { // clip: the video in references/ it's cut from
  'guy-start': 'guy_start.mp4', 'guy-end': 'guuy_end.mp4',
  'baby-start': 'baby_start.mp4', 'baby-end': 'baby_finish.mp4',
  'boy-start': 'baby_dylan_start.mp4', 'boy-end': 'baby_dylan_finish.mp4',
  'dog-start-1': 'dog_start.mp4', 'dog-end-1': 'dog_end.mp4',
  'rooster-1': 'barn_chicken.mp4', 'hen-1': 'chickens.mp4', 'cow-1': 'cows.mp4', 'pig-1': 'pigs.mp4',
  'horse-1': 'horses.mp4', 'statue-1': 'horse_race.mp4', 'farmer-1': 'farmer.mp4',
  'guy-bump-1': 'guycrash.mp4', 'baby-bump-1': 'babycrash.mp4', 'boy-bump-1': 'babydylancrash.mp4', 'dog-bump-1': 'dogcrash.mp4',
  boom: 'boom.mp4', // (the wall of tiles breaking to show the level)
};
const TARGET_MEAN = -20;  // dB, vroom's level
const LIMIT = 0.9;        // the loudest peak allowed after leveling (of full scale)
const PAUSE = 0.6;        // a quiet gap this long (s) between takes splits them
const SHORTEST = 0.25;    // anything shorter than this is a click, not a take (s)
const PAD = 0.06;         // breathing room kept either side of each take (s)
const BACKGROUND = 18;    // a "take" this many dB quieter than the memo's loudest take is
                          // just background hiss between takes: dropped, never boosted
const AUDIO = /\.(m4a|mp3|wav|aac|ogg|opus|flac|caf|amr|3gp|webm|mp4|mov)$/i;

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const inDir = path.resolve(process.argv[2] ?? path.join(root, 'recordings'));
const outDir = path.resolve(process.argv[3] ?? path.join(root, 'public/sounds'));

const stderrOf = (args) => {
  const r = spawnSync('ffmpeg', ['-hide_banner', '-nostdin', ...args], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`ffmpeg failed: ${r.stderr.split('\n').slice(-4).join(' ')}`);
  return r.stderr;
};
const volume = (file) => {
  const e = stderrOf(['-i', file, '-af', 'volumedetect', '-f', 'null', '-']);
  return { mean: Number(/mean_volume: (-?[\d.]+) dB/.exec(e)?.[1] ?? -91), max: Number(/max_volume: (-?[\d.]+) dB/.exec(e)?.[1] ?? -91) };
};
const duration = (file) => Number(/Duration: (\d+):(\d+):([\d.]+)/.exec(stderrOf(['-i', file, '-f', 'null', '-']))?.slice(1).reduce((a, v) => a * 60 + Number(v), 0) ?? 0);
const slug = (s) => s.toLowerCase().replace(/\.[^.]+$/, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'clip';

// which moment a memo belongs to: its folder, or the start of its name
function groupOf(rel) {
  const parts = rel.split(path.sep);
  if (parts.length > 1 && GROUPS.includes(parts[0].toLowerCase())) return parts[0].toLowerCase();
  const name = path.basename(rel).toLowerCase();
  return GROUPS.find((g) => name.startsWith(g) && !/[a-z]/.test(name[g.length] ?? '')) ?? null;
}

function walk(dir, base = dir) {
  if (!fs.existsSync(dir)) return [];
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    if (d.isDirectory()) return walk(p, base);
    return AUDIO.test(d.name) ? [path.relative(base, p)] : [];
  });
}

// the takes in a memo: the stretches between pauses, as [start, end] seconds
function takes(wav, len, max) {
  const noise = Math.max(-60, max - 32); // quiet = 32 dB under the loudest moment
  const e = stderrOf(['-i', wav, '-af', `silencedetect=noise=${noise}dB:d=${PAUSE}`, '-f', 'null', '-']);
  const quiet = [];
  let start = null;
  for (const line of e.split('\n')) {
    const a = /silence_start: (-?[\d.]+)/.exec(line), b = /silence_end: ([\d.]+)/.exec(line);
    if (a) start = Math.max(0, Number(a[1]));
    if (b && start !== null) { quiet.push([start, Number(b[1])]); start = null; }
  }
  if (start !== null) quiet.push([start, len]);
  const out = [];
  let t = 0;
  for (const [q0, q1] of quiet) { if (q0 - t >= SHORTEST) out.push([t, q0]); t = q1; }
  if (len - t >= SHORTEST) out.push([t, len]);
  return out;
}

// one take cut out of a whole recording, trimmed tight to where the sound starts and stops
function cutOut(wav, len, a, b, i) {
  const raw = path.join(tmp, `raw${i}.wav`), cut = path.join(tmp, `take${i}.wav`);
  stderrOf(['-y', '-i', wav, '-ss', Math.max(0, a - 0.3).toFixed(3), '-to', Math.min(len, b + 0.3).toFixed(3), raw]);
  const edge = `${(volume(raw).max - 30).toFixed(1)}dB`; // quieter than this at either end is trimmed
  const trim = `silenceremove=start_periods=1:start_threshold=${edge}:start_silence=${PAD}`;
  stderrOf(['-y', '-i', raw, '-af', `${trim},areverse,${trim},areverse`, cut]);
  return { cut, v: volume(cut), dur: duration(cut) };
}

// a cut take, leveled and saved as <file>.mp3; returns how loud it came out
function save({ cut, v, dur }, file) {
  stderrOf(['-y', '-i', cut, '-af',
    `volume=${(TARGET_MEAN - v.mean).toFixed(2)}dB,alimiter=limit=${LIMIT}:level=false,afade=t=in:d=0.01,afade=t=out:st=${Math.max(0, dur - 0.06).toFixed(3)}:d=0.06`,
    '-map_metadata', '-1', '-ac', '1', '-ar', '44100', '-c:a', 'libmp3lame', '-q:a', '5', path.join(outDir, file + '.mp3')]);
  return volume(path.join(outDir, file + '.mp3'));
}

const memos = walk(inDir);
console.log(`recordings: ${inDir}\nsounds:     ${outDir}\n`);
if (!memos.length) console.log(`No memos found. Make the folders ${GROUPS.map((g) => g + '/').join(', ')} inside ${path.relative(process.cwd(), inDir) || inDir} and drop memos in.`);
fs.mkdirSync(outDir, { recursive: true });
const tmp = fs.mkdtempSync(path.join(process.env.TMPDIR || os.tmpdir(), 'stego-sounds-'));
const made = [];
for (const rel of memos) {
  const group = groupOf(rel);
  if (!group) { console.log(`skip  ${rel}  (not in a ${GROUPS.join('/')} folder, and its name doesn't start with one)`); continue; }
  const src = path.join(inDir, rel);
  const wav = path.join(tmp, 'whole.wav');
  stderrOf(['-y', '-i', src, '-vn', '-ac', '1', '-ar', '44100', wav]);
  const len = duration(wav), { max } = volume(wav);
  const parts = takes(wav, len, max);
  if (!parts.length) { console.log(`skip  ${rel}  (silent)`); continue; }
  const name = slug(path.basename(rel)).replace(new RegExp(`^${group}-?`), '');
  const cuts = parts.map(([a, b], i) => cutOut(wav, len, a, b, i));
  const loudest = Math.max(...cuts.map((c) => c.v.mean));
  const keep = cuts.filter((c) => c.v.mean >= loudest - BACKGROUND && c.dur >= SHORTEST);
  if (keep.length < cuts.length) console.log(`      (${rel}: ${cuts.length - keep.length} quiet stretch${cuts.length - keep.length > 1 ? 'es' : ''} of background noise left out)`);
  keep.forEach(({ cut, v, dur }, i) => {
    const file = `${group}-${name || 'clip'}${keep.length > 1 ? '-' + (i + 1) : ''}`;
    const parts = keep; // (for the "take i of n" note below)
    const after = save({ cut, v, dur }, file);
    made.push(file);
    console.log(`made  ${file}.mp3  ${dur.toFixed(1)} s  (from ${rel}${parts.length > 1 ? `, take ${i + 1} of ${parts.length}` : ''}; ` +
      `level ${v.mean.toFixed(1)} → ${after.mean.toFixed(1)} dB average, peak ${after.max.toFixed(1)} dB)` +
      (dur > 4 && group !== 'roar' && !ANIMALS.includes(group) && !group.endsWith('-bump') ? '  — long: no other voice plays until it ends' : ''));
  });
}
// the drivers' lines and the animals, each one video, one clip
for (const [file, video] of Object.entries(VIDEOS)) {
  const src = path.join(root, 'references', video), wav = path.join(tmp, 'whole.wav');
  if (!fs.existsSync(src)) { console.log(`skip  ${file}  (no references/${video}: whatever was made from it before stays)`); continue; }
  stderrOf(['-y', '-i', src, '-vn', '-ac', '1', '-ar', '44100', wav]);
  const len = duration(wav), take = cutOut(wav, len, 0, len, 0), after = save(take, file);
  console.log(`made  ${file}.mp3  ${take.dur.toFixed(1)} s  (from references/${video}; level ${take.v.mean.toFixed(1)} → ${after.mean.toFixed(1)} dB average, peak ${after.max.toFixed(1)} dB)`);
}
fs.rmSync(tmp, { recursive: true, force: true });

// the list the game reads: every <moment>-*.mp3 in the sounds folder
const list = Object.fromEntries(GROUPS.map((g) => [g, fs.readdirSync(outDir).filter((f) => f.startsWith(g + '-') && f.endsWith('.mp3')).map((f) => f.slice(0, -4)).sort()]));
fs.writeFileSync(path.join(outDir, 'clips.json'), JSON.stringify(list, null, 2) + '\n');
console.log(`\nclips.json: ${GROUPS.map((g) => `${list[g].length} ${g}`).join(', ')}`);
const none = GROUPS.filter((g) => !list[g].length);
if (none.length) console.log(`(the made-up stand-in sound still plays for: ${none.join(', ')})`);
