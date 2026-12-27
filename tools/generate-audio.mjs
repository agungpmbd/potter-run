// Makes the recordings in assets/audio with your own ElevenLabs API key: Kak Sihir's lines,
// the music and the dragon's sounds. Files that are already there are kept, so running it
// again only makes what is missing and costs nothing extra.
//
//   ELEVENLABS_API_KEY=... node tools/generate-audio.mjs [options]
//
//   --name Budi     also record the lines with this name (can be given more than once)
//   --voice <id>    use this voice of your account
//   --fresh         record every line again, in the best matching voice of your account
//   --only lines    lines, music or effects
//   --dry-run       only show what would be made
import { access, mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { EFFECTS, RECIPES, effect, listVoices, music, speech } from '../js/eleven.js';
import { LINES, NAMELESS, cleanName, personal, plain } from '../js/lines.js';

const FOLDER = fileURLToPath(new URL('../assets/audio/', import.meta.url));
const { values: opt } = parseArgs({ options: {
  name: { type: 'string', multiple: true, default: [] }, voice: { type: 'string' }, only: { type: 'string' },
  fresh: { type: 'boolean', default: false }, 'dry-run': { type: 'boolean', default: false },
} });
const wants = (what) => !opt.only || opt.only === what;
const manifest = await readFile(join(FOLDER, 'manifest.json'), 'utf8').then(JSON.parse, () => ({}));
manifest.lines ??= {};
// Lines with a name belong to one family. They are listed in nama/, which Git ignores.
const own = await readFile(join(FOLDER, 'nama/names.json'), 'utf8').then(JSON.parse, () => ({}));
own.lines ??= {};
if (opt.fresh) { manifest.lines = {}; own.lines = {}; delete manifest.voice; }
const fileOf = (words) => own.lines[words] ?? manifest.lines[words];
const there = (file) => Boolean(file) && access(join(FOLDER, file)).then(() => true, () => false);

async function save(file, bytes) {
  await mkdir(dirname(join(FOLDER, file)), { recursive: true });
  await writeFile(join(FOLDER, file), Buffer.from(bytes));
  await writeFile(join(FOLDER, 'manifest.json'), `${JSON.stringify(manifest, null, 2)}\n`);
  if (Object.keys(own.lines).length) await writeFile(join(FOLDER, 'nama/names.json'), `${JSON.stringify(own, null, 2)}\n`);
  console.log(`  ${file}`);
}

// Every line with its file name: jump-1, jump-2, ... and nama/budi-go for the lines with a name
const wanted = new Map();
for (const [kind, { lines }] of Object.entries(LINES)) {
  lines.forEach((line, i) => {
    const file = lines.length > 1 ? `${kind}-${i + 1}` : kind;
    const add = (text, name) => { if (!wanted.has(plain(text))) wanted.set(plain(text), { text, file: `${name}.mp3` }); };
    if (!personal(line)) { add(line, file); return; }
    add(NAMELESS[line], file);
    for (const n of opt.name.map(cleanName)) add(line.replaceAll('{n}', n), `nama/${n.toLowerCase().replace(/[^a-z0-9]+/g, '-')}-${file}`);
  });
}
const todo = [];
if (wants('lines')) for (const [words, line] of wanted) if (!(await there(fileOf(words)))) todo.push({ words, ...line });
const extra = [];
if (wants('effects')) for (const name of Object.keys(EFFECTS)) if (!(await there(manifest[name]))) extra.push(name);
if (wants('music') && !(await there(manifest.music))) extra.push('music');

const letters = todo.reduce((n, l) => n + l.text.length, 0);
console.log(`To make: ${todo.length} lines (${letters} characters)${extra.length ? `, ${extra.join(', ')}` : ''}.`);
if (opt['dry-run']) for (const l of todo) console.log(`  ${l.file}  ${l.words}`);
if (opt['dry-run'] || (!todo.length && !extra.length)) process.exit(0);
const key = process.env.ELEVENLABS_API_KEY;
if (!key) { console.error('Set ELEVENLABS_API_KEY first. The key is only read from there and never saved.'); process.exit(1); }

try {
  if (todo.length) {
    const voices = await listVoices(key);
    const id = opt.voice ?? manifest.voice?.id ?? voices[0].id;
    if (manifest.voice && manifest.voice.id !== id) throw new Error('The files so far are in another voice. Add --fresh to record all of them again.');
    manifest.voice ??= { id, name: voices.find((v) => v.id === id)?.name ?? id };
    console.log(`Voice: ${manifest.voice.name}`);
    let at = 0; // the model settings this key accepts, found with the first line
    for (const { words, text, file } of todo) {
      for (;;) {
        const recipe = RECIPES[at];
        try {
          const bytes = await speech(key, id, recipe.directions ? text : words, recipe);
          (file.startsWith('nama/') ? own : manifest).lines[words] = file;
          await save(file, bytes);
          break;
        } catch (err) { if (!['refused', 'plan'].includes(err.kind) || ++at >= RECIPES.length) throw err; }
      }
    }
  }
  for (const name of extra) {
    const bytes = name === 'music' ? await music(key) : await effect(key, name);
    manifest[name] = `${name}.mp3`;
    await save(manifest[name], bytes);
  }
  console.log('Done.');
} catch (err) {
  console.error(`Stopped: ${err.message}\nWhat was made so far is kept. Run the same command again to go on.`);
  process.exit(1);
}
