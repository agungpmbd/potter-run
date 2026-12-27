// Everything Kak Sihir, the big-sibling wizard, can say. {n} becomes the player's name.
//
// The recordings that come with the game are in assets/audio, and its manifest.json says which
// line is in which file. After changing a line here, run tools/generate-audio.mjs.
// Keep the list small: every line costs ElevenLabs credits once per voice, and the lines with
// {n} once more per name.
//
// [Square brackets] are acting directions for eleven_v3. They are never shown on screen
// and are removed for voices that would read them aloud.
//
// level decides who may interrupt whom: 1 praise, 2 cues, 3 comfort, 4 must be heard now.
export const LINES = {
  hands: { level: 4, lines: ['[excited] Angkat kedua tanganmu tinggi-tinggi! [curious] Siap menggunakan sihir?'] },
  go: { level: 4, lines: ['[gasps] Awas ada naga api! [shouting] Ayo {n}, lari!'] },
  jump: { level: 2, lines: ['[excited] Hop! Lompat!', '[excited] Ayo, lompat!'] },
  right: { level: 2, lines: ['[excited] Geser ke kanan!'] },
  left: { level: 2, lines: ['[excited] Geser ke kiri!'] },
  fire: { level: 4, lines: ['[gasps] Awas, semburan api naga!'] },
  run: { level: 2, lines: ['[excited] Ayo, lari lebih cepat!'] },
  start: { level: 2, lines: ['[excited] Lari di tempat, supaya kita maju!'] },
  spell: { level: 2, lines: ['[excited] Ayunkan tanganmu! Keluarkan sihirnya!'] },
  duck: { level: 2, lines: ['[gasps] Awas kepala! [excited] Menunduk!', '[excited] Ayo, menunduk!'] },
  shield: { level: 4, lines: ['[gasps] Awas, api besar! [excited] Silangkan tanganmu!'] },
  // Practice before the run: what to do, and what he says when it worked
  practice: { level: 2, lines: ['[excited] Ayo, kita latihan gerakan dulu!'] },
  cross: { level: 2, lines: ['[excited] Silangkan tanganmu di depan dada! Ucapkan: Perisai Cermin!'] },
  didRun: { level: 3, lines: ['[cheering] Wuuush! [excited] Larimu kencang sekali!'] },
  didJump: { level: 3, lines: ['[gasps] Waaah, tinggi sekali lompatnya! [laughs]'] },
  didDuck: { level: 3, lines: ['[happy] Pintar!'] },
  didStep: { level: 3, lines: ['[excited] Kanan, kiri! Lincah sekali!'] },
  didSpell: { level: 3, lines: ['[excited] Keren sekali sihirnya!'] },
  didShield: { level: 3, lines: ['[cheering] Perisai Cermin! [excited] Kuat sekali!'] },
  ready: { level: 3, lines: ['[cheering] Latihan selesai! [excited] Sekarang siap jadi penyihir!'] },
  reflect: { level: 3, lines: ['[cheering] Perisai Cermin! [excited] Hebat, {n}! Apinya berbalik!'] },
  broom: { level: 4, lines: ['[gasps] Sapu terbang! [excited] Kepakkan tanganmu seperti burung!'] },
  flap: { level: 2, lines: ['[excited] Kepak, kepak! Terbang lebih tinggi!'] },
  land: { level: 3, lines: ['[happy] Mendarat! [excited] Ayo, lari lagi!'] },
  smash: { level: 1, lines: ['[excited] Keren sekali sihirnya!'] },
  last: { level: 3, lines: ['[gasps] Hati-hati! Hatinya tinggal satu!'] },
  praise: { level: 1, lines: ['[happy] Pintar!', '[excited] Keren sekali sihirnya!', '[excited] Hebat, {n}!'] },
  high: { level: 1, lines: ['[gasps] Waaah, tinggi sekali lompatnya! [laughs]', '[happy] Pintar!', '[excited] Hebat, {n}!'] },
  stumble: { level: 3, lines: ['[laughs] Hehe, ups! Hampir kena! [warmly] Tidak apa-apa, [excited] ayo lari lagi!'] },
  push: { level: 3, lines: ['[excited] Wuuush! Naganya mundur! [laughs]'] },
  near: { level: 3, lines: ['[gasps] Lihat, itu Kastil Awan! [excited] Sedikit lagi!'] },
  away: { level: 4, lines: ['[curious] Lho, kamu di mana? [warmly] Ayo kembali ke depan kamera!'] },
  caught: { level: 4, lines: ['[laughs] Aduh, naganya menangkap kita! [warmly] Tidak apa-apa. [excited] Angkat kedua tangan, kita coba lagi!'] },
  finish: { level: 4, lines: ['[cheering] Horeee! [excited] {n} berhasil sampai di Kastil Awan!'] },
  again: { level: 4, lines: ['[excited] Angkat kedua tangan untuk main lagi!'] },
};
// Said when nobody has recorded the line with this player's name.
export const NAMELESS = {
  '[gasps] Awas ada naga api! [shouting] Ayo {n}, lari!': '[gasps] Awas ada naga api! [shouting] Ayo, lari!',
  '[excited] Hebat, {n}!': '[excited] Hebat!',
  '[cheering] Perisai Cermin! [excited] Hebat, {n}! Apinya berbalik!': '[cheering] Perisai Cermin! [excited] Hebat! Apinya berbalik!',
  '[cheering] Horeee! [excited] {n} berhasil sampai di Kastil Awan!': '[cheering] Horeee! [excited] Kita berhasil sampai di Kastil Awan!',
};
export const JOINT = ' dan ';

export const personal = (line) => line.includes('{n}');
export const plain = (line) => line.replace(/\[[^\]]*\]/g, ' ').replace(/\s+/g, ' ').trim();
// Brackets in a name would be taken for acting directions.
export const cleanName = (name) => name.replace(/[[\]{}<>]/g, '').replace(/\s+/g, ' ').trim();

// The list of recordings one game needs. `who` holds one entry per name that can be called:
// each player, and with two players also both together.
export function buildPack(who) {
  const all = new Set();
  for (const { lines } of Object.values(LINES)) {
    for (const line of lines) {
      if (!personal(line)) all.add(line);
      else for (const n of who) all.add(line.replaceAll('{n}', n));
    }
  }
  return [...all];
}
// Lines that name everybody never name one player alone, and the other way round.
export const TOGETHER = ['go', 'finish'];
