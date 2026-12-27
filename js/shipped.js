// The recordings and sounds that come with the game, in assets/audio. manifest.json lists them:
//   voice   the ElevenLabs voice that speaks, { id, name }
//   lines   words of a line -> file
//   loops   the game's own orchestra, { melody, chase } -> file
//   music, roar, whoosh -> file
// Anything missing is left out of the list, and the game makes do without it.
//
// nama/names.json adds the family's own part, which stays out of Git:
//   name    filled in on the start screen the first time
//   lines   the lines with a name -> file
const FOLDER = 'assets/audio/';

let manifest;
export function shipped() {
  const list = (file) => fetch(FOLDER + file).then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  manifest ??= Promise.all([list('manifest.json'), list('nama/names.json')])
    .then(([m, own]) => ({ voice: null, ...m, name: own.name ?? '', lines: { ...m.lines, ...own.lines } }));
  return manifest;
}
export async function shippedFile(file) {
  const res = await fetch(FOLDER + file).catch(() => null);
  if (res?.ok) return res.arrayBuffer();
  console.warn(`${FOLDER}${file} could not be loaded`);
  return null;
}
