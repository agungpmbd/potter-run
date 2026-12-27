# Spellbound Dash

A 3D wizard runner for small children, played with the whole body in front of a TV. The laptop's webcam watches the living room: running on the spot makes the wizard run, standing still makes him stop, jumping makes him jump, crouching makes him duck, stepping left or right changes lanes, swinging one arm casts a spell, crossing both arms raises a shield, and flapping them flies a broom. A pale dragon with broken chains follows close behind, and Kastil Awan, a castle in the clouds, waits at the end.

Everything on screen and everything Kak Sihir, the big-brother wizard, says is in Indonesian. Code and documents are in English.

![The start screen: a small wizard on a red carpet, with the dragon flying behind him](docs/screenshots/start.jpg)

| | |
| --- | --- |
| ![The practice list beside the camera picture, which reports a jump](docs/screenshots/practice.jpg) Practising the movements | ![A magic net across the corridor and the cue Menunduk](docs/screenshots/duck.jpg) Ducking under a magic net |
| ![The dragon breathes fire along the middle lane of a bridge](docs/screenshots/dragon.jpg) Dodging the dragon's fire | ![A round shield of light throws the fire back in the library](docs/screenshots/shield.jpg) The mirror shield throws it back |
| ![The wizard flies over the bridge on a broom, along a trail of stars](docs/screenshots/broom.jpg) Flying the broom | ![Two wizards cheer in front of the castle under fireworks](docs/screenshots/castle.jpg) Two players reach the castle |

In the practice picture the camera image is blacked out, so only the skeleton shows.

## Play

**In the browser:** open <https://agungpmbd.github.io/spellbound-dash/> in Chrome or Safari on a laptop with a webcam, or on an iPad, and allow the camera. Nothing has to be installed. The first visit downloads about 20 megabytes. The camera has not been tried on phones yet.

**On your own laptop**, also without internet, you need a laptop with a webcam, Google Chrome and [Node.js](https://nodejs.org) 18 or newer. Get the game with

```bash
git clone https://github.com/agungpmbd/spellbound-dash.git
```

There is nothing else to install or build, and the game works without internet.

**On a Mac:** double-click the app **Spellbound Dash** on the Desktop. It starts the game without a Terminal window and opens it fullscreen on the TV, or on the Mac when no other screen is connected. Drag it to the Dock if you like. To make the app, the first time or after moving this folder, run

```bash
tools/launcher/build.sh
```

`Start Spellbound Dash.command` still works too, and shows what the server says in a Terminal window.

**On any computer:** open a terminal in this folder and run

```bash
npm start
```

All of them start a small server on your own laptop and open Chrome at <http://localhost:4280>. If Chrome does not open, go to that address yourself. `npm start` opens an ordinary Chrome window and does not look for the TV.

**To stop:** close the terminal window. The app leaves the server running in the background after the game window is closed, so the next start is instant. It only answers this laptop, and ends when the Mac is shut down or when you double-click `Stop Spellbound Dash.command`. The server's messages are in `logs/server.log`.

Then:

1. Type the child's name and choose one or two wizards.
2. Optional: paste an ElevenLabs API key and press **Periksa**.
3. Press **Main dengan kamera** and allow the camera when Chrome asks. The game goes fullscreen.
4. Step back until the whole body is in the picture. Then practise the six movements, and **raise both hands** to start 3-2-1.

At the end of a run, at the castle or after the dragon has won, raising both hands starts the next one, so nobody has to walk to the laptop.

### Practice before the run

The list beside the camera picture goes through running, jumping, ducking, stepping to both sides, casting a spell and the mirror shield, **Perisai Cermin**. The current one is gold and shows with a stick figure what to do; the bar in it fills as the movement gets close. When the camera recognises it, a gold banner on the picture says so, for example *Gerakan Terdeteksi: Perisai Cermin! (Tangan X)*, Kak Sihir cheers, and the next one comes.

- Nobody gets stuck. After 15 seconds in the picture without success the next movement comes, and the missed one is marked *nanti lagi*. It can still be made up for at the end.
- Raised hands start the run only after the last movement. **Mulai sekarang** skips the rest at any time, **Ulangi Latihan** starts over.
- With two wizards both have to show each movement.
- **Latihan gerakan dulu sebelum mulai** in the settings switches this off. Then raised hands start the run at once, and the button **Latihan gerakan dulu** still offers the practice.
- Flying the broom is not in the list. The game explains it when the broom comes.

To try it without jumping about, use the keys of the table below: hold `↑` for running, press the others once. `H` raises both hands.

Press `P`, or `Esc` in fullscreen, to pause.

## Set up the room

- Connect the TV by HDMI **before** you open the game. Choose *extended display* in System Settings, Displays, so the Mac's own screen stays free; mirroring works too. In the Mac's sound settings, choose the TV as output.
- Put the laptop below or beside the TV, lid open, webcam facing the room.
- Stand about 2 to 3 metres back, so the picture shows the child from head to knees at least. Seeing the feet too makes jumps more reliable.
- Light the child from the front. A bright window behind him makes tracking worse.
- Clear the floor. Rugs slip, and he will be looking at the TV. Stay with him while he plays.

With two players, the first name is the person on the **left** of the picture. Leave an arm's length between you.

## The game on the TV

- With several screens connected, the game goes to the largest one that is not the Mac's own.
- Connected the TV later? Click Spellbound Dash again. The game moves there and starts from the title screen. If it is already on the right screen, the click only brings it to the front.
- To leave fullscreen press `Control` `Command` `F`; to close the game press `Command` `Q`.
- The game has a Chrome profile of its own, in `~/Library/Application Support/Spellbound Dash`, so it never touches your other windows and tabs. Chrome therefore asks for the camera once more, and settings and best score start fresh there. Delete that folder to reset them.
- `logs/launcher.log` lists every screen found with its name, resolution and position, which one was chosen, and whether fullscreen worked.
- Normally no permission is needed. Only if Chrome does not go fullscreen by itself, the launcher tries kiosk mode and explains once, in Indonesian, how to allow **Spellbound Dash** under System Settings, Privacy & Security, Accessibility. With that permission it presses `Control` `Command` `F` for you. Building the app again makes macOS forget the permission.

## If moves are missed

Open **Pengaturan untuk Ayah** on the start screen or while paused and press **Coba dengan kamera** (during camera play it is on already). You see the camera picture with the skeleton, and next to each slider what the game reads right now: steps per second, jumps, ducking, the lane, spells, crossed arms and flapping. Try a movement, move its slider, try again. **Tampilkan bacaan gerakan saat bermain** keeps a small version of this under the camera picture during a run.

| What happens | Do this |
| --- | --- |
| Jumps are missed | Slide **Lompat** to the right |
| The wizard jumps while he only runs | Slide **Lompat** to the left |
| He has to step too far to change lane | Slide **Geser** to the right |
| He has drifted away from the middle | Pause and press **Jadikan tempat ini titik tengah** |
| The wizard stops or is slow although he runs | Slide **Lari di tempat** to the right, and make sure his knees are in the picture |
| The wizard runs although he stands still | Slide **Lari di tempat** to the left |
| Spells are missed | Slide **Ayunan sihir** to the right. The arm has to hang down first, then go forward or up quickly |
| Spells fly by themselves | Slide **Ayunan sihir** to the left |
| Ducking is missed | Slide **Menunduk** to the right. Bending the knees or bowing both count; the shoulders have to go down clearly |
| The wizard ducks while he only runs | Slide **Menunduk** to the left |
| The shield does not come | Slide **Tangan silang** to the right. The wrists have to pass each other in front of the chest and stay there for a moment |
| The shield comes by itself | Slide **Tangan silang** to the left |
| He flaps but does not rise | Slide **Kepak sayap** to the right. Both arms go up and down together, or one raised hand waves |
| The wrong camera is used | Choose it under **Kamera** |

The camera picture shows the three standing zones as dashed lines.

## Game rules

- **The wizard only moves while the child runs on the spot.** When he stands still the corridor stops too, a hint appears, and the dragon comes a little closer to look. Waiting never costs a heart. Lanes, jumps and spells still work.
- A run to the castle takes about two and a half minutes of running. Obstacles come faster and in harder combinations on the way. The bar at the bottom shows how far it is.
- There are three hearts, shared when two play. Bumping into something or standing in dragon fire costs one and lets the dragon come closer. When the last one is gone the wizard falls down, the dragon swoops over him, lands in front on his feet and wings, roars and breathes fire, and the run is over.
- **Mode Santai / Kebal (tanpa kalah)** in the settings switches the hearts off: every run reaches the castle. It is off at first.
- About 1.5 to 2 seconds before an obstacle a big banner shows **Lompat!**, **Menunduk!**, **Geser Kiri!** or **Geser Kanan!**, and Kak Sihir says it. A jump or a duck that comes a little early still counts.
- Low obstacles (a cauldron, a floating trunk, embers, a fallen pillar) can be jumped or walked round. Tall stacks must be walked round, and a bookcase blocks two lanes. There is always a way past without a spell.
- **Ducking:** fireballs float at head height over one lane, and a magic net hangs across all three. A bright edge, arrows pointing down and a glowing patch of floor show the gap. The wizard slides through and stays low as long as the child does, up to three seconds. Spells break these too.
- **Perisai Cermin:** every second attack of the dragon is a big one. The whole mirror glows red, the fire can be seen climbing up his chest, and **Silangkan Tangan!** appears about four seconds before the fire. Arms crossed like an X raise a wall of light, which throws the fire back at the dragon for eight stars. An early shield stays up until the fire is over. Without it, one lane is still free of fire. Used at other times, the shield lasts about two seconds, or six with the arms kept crossed, and then rests for two and a half.
- **Sapu terbang:** every 30 to 40 seconds of running the wizard climbs on a broom for about eight seconds. Up there nothing can hit him, and he never stops. Flapping both arms makes him rise and go faster, along a trail of extra stars. After landing the floor stays free for a moment.
- **Spells:** swing one arm forward or up. A glowing star flies down the lane and breaks the first enchanted thing: everything that glows, such as crates, cauldrons, trunks and embers. That is worth three stars, embers five. Stone and bookcases stop it. Into the dragon's face, while he hovers in front, it is worth three. The ring on the left shows when the wand is ready again, after three seconds.
- When lanes glow with arrows, the dragon is about to breathe fire along them, later in the run along two lanes or twice in a row. One lane is always safe, marked by stars.
- 30 stars fill the bar, throw the dragon back and return a lost heart. Permata Surya, a glowing sun gem that drifts from lane to lane, is worth five.
- The gold mirror at the top shows how close the dragon is. On the last stretch he has given up: the mirror draws aside and shows the castle ahead. The castle can also be seen from far away on every star bridge.
- If everyone leaves the picture the game waits, and carries on when someone returns.
- **Kecepatan** chooses between **Sedang** and **Cepat**.

Keyboard, also during camera play:

| | One wizard | Two: the first | Two: the second |
| --- | --- | --- | --- |
| Run (hold) | `↑` or `W` | `↑` | `W` |
| Change lane | `←` `→` or `A` `D` | `←` `→` | `A` `D` |
| Jump | `Space` or `S` | `Space` | `S` |
| Duck (hold to stay down) | `↓` or `X` | `↓` | `X` |
| Cast a spell | `F`, `E` or `Enter` | `Enter` | `F` or `E` |
| Perisai Cermin (hold to keep it) | `Q` or `M` | `M` | `Q` |
| Flap on the broom | hold the run key, or tap jump | the same | the same |

## Kak Sihir's voice

His lines are recordings in `assets/audio`, made once with ElevenLabs, so starting or reloading the game asks nobody for anything and uses no credits. `manifest.json` there says which line is in which file and which voice speaks. A line without a recording is spoken by the computer's Indonesian voice (Damayanti on a Mac). If the Mac has none, add one: System Settings, Accessibility, Spoken Content, System voice, Manage Voices, Indonesian, then restart Chrome.

**Names.** Any name works, and hears the recordings without a name in them. To have it spoken, paste an ElevenLabs API key on the start screen: the few lines with the name are recorded while a magic wand waves, and stay in this browser. The key needs access to Text to Speech and Voices, plus Music and Sound Effects if you want those made anew. A free ElevenLabs plan may refuse the voice of the files through a key; then choose one of your own voices.

**Another voice.** With a key, **Suara Kak Sihir** in the settings lists the voices in *your* account. Choosing one records every line in that voice, about 1,650 characters for one player and 2,100 for two. It uses `eleven_v3` with stability 0.35, similarity 0.8 and style 0.65. If ElevenLabs refuses 0.35 for v3 it uses 0.5, and if the key has no v3 it uses `eleven_multilingual_v2`.

If something fails, the recordings of the game take over and a message says why. Nothing is ever requested during a run.

### Make the missing recordings

```bash
node tools/generate-audio.mjs --name Budi --dry-run
```

lists what is not recorded yet. To make it, put your API key in the environment variable `ELEVENLABS_API_KEY` and run the same command without `--dry-run`. It looks up the voices of your account, only makes what is missing, and stores the files and the manifest. `--fresh` records all lines again in the best matching voice of your account.

Lines with a name go into `assets/audio/nama`, with their own list `names.json`. Git ignores that folder, so a child's name never ends up in the repository. Add `"name": "Budi"` to that list to have the name filled in at the start.

## Music and dragon

The built-in orchestra (celesta, glockenspiel, pizzicato, flute and horns, composed by the game's own code) is stored as two seamless loops, `orchestra-*.flac`. The dragon's roar is a recording too, `roar.mp3`; his fire is made by the game. When `music.mp3` and `whoosh.mp3` have been made with the command above, the game plays those instead. Music plays at 28% and glides down to a quarter of that while Kak Sihir speaks.

**Rekam ulang suara** and **Buat ulang musik** throw versions saved in the browser away and make new ones, which uses credits again. ElevenLabs Music needs a paid plan when used with a key; on a free one the game asks for a 30 second loop from Sound Effects instead.

## The boy wizard, the dragon and the castle

All three are modelled by scripts: `tools/build_wizard.py`, `build_dragon.py` and `build_castle.py` make `wizard.glb`, `dragon.glb` and `castle.glb` in `assets/models`, where a preview picture of each lies next to it. Change colours or shapes in the script and build it again with Blender, for example:

```bash
/Applications/Blender.app/Contents/MacOS/Blender --background --python tools/build_wizard.py
```

Add `-- some-folder` at the end to get preview pictures too. The cape, robe skirt and scarf ends are moving cloth and belong to the game (`js/wizard.js`). The dragon is one skin over a skeleton. Blender supplies two poses, flying and standing, and `js/dragon.js` moves the bones: wing beats, neck, tail, jaw, chain, and the glow of the fire in his throat. The second player's wizard is still built entirely in code.

## Privacy

Camera pictures are processed on the laptop and never saved or sent. MediaPipe has usage logging built in, which `js/no-logging.js` blocks. The server only answers this computer, and also forbids the page from contacting anything except ElevenLabs. Without an ElevenLabs key nothing is sent anywhere. With one, the lines with the names, or all lines for another voice, are sent to ElevenLabs. Voices marked "(online)" in Settings are sent to the browser maker; the default choice is a voice on the computer. The key is stored only if you tick **Ingat key ini di laptop**.

The version on GitHub Pages works the same way and does not ask for an ElevenLabs key. GitHub, which hosts it, sees that the page is visited, as with every website.

## Files

| File | Purpose |
| --- | --- |
| `server.js` | Local web server, no dependencies |
| `tools/launcher/` | `build.sh` makes `Spellbound Dash.app`; `start.sh` starts the server, `open.sh` and `screen.js` put the game on the TV |
| `index.html`, `css/style.css` | Screens and their look |
| `js/main.js` | Screens, settings, keyboard, frame loop |
| `js/game.js` | Rules, course, dragon attacks, scoring, cameras |
| `js/motion.js` | Body landmarks to run, jump, duck, step, cast, crossed arms and flapping |
| `js/practice.js` | The six movements before the run: order, ticks and patience |
| `js/pose.js`, `js/pose-worker.js` | Webcam and MediaPipe Pose |
| `js/no-logging.js` | Keeps MediaPipe from reporting to Google |
| `js/world.js`, `props.js`, `wizard.js`, `dragon.js`, `particles.js` | 3D models |
| `assets/models/`, `tools/build_*.py`, `tools/blender_kit.py` | The boy wizard, the dragon and the castle, and the Blender scripts that make them |
| `assets/audio/`, `tools/generate-audio.mjs` | Recordings and music, and the script that makes missing ones |
| `js/build.js`, `js/stage.js` | Low-poly toolkit; renderer, lights and mirror |
| `js/audio.js` | Music, mixing and sound effects |
| `js/lines.js`, `js/voice.js` | What Kak Sihir says, and how |
| `js/shipped.js` | Finds the files in `assets/audio` |
| `js/eleven.js`, `js/samples.js` | ElevenLabs and saved recordings; trimming, levelling and looping |
| `vendor/` | Three.js, MediaPipe, pose models and fonts, with licences |

Change what Kak Sihir says in `js/lines.js`, then run `tools/generate-audio.mjs`. Speeds and the distance to the castle are in `PACES` at the top of `js/game.js`.

Run the motion and sound tests with `npm test`. `tests/autoplay.js` lets the game play itself in the browser console.

## The website

GitHub Pages publishes the `main` branch as it is, so every push changes the public game within minutes. `.nojekyll` tells it to leave the files alone. Off `localhost`, `js/main.js` hides the ElevenLabs key.

## Contributing

Issues and pull requests are welcome, in Indonesian or English.

1. Fork and clone the repository, then run `npm run serve` and open <http://localhost:4280> in Chrome. There is no build step: change a file and reload.
2. No camera at hand? **Main dengan keyboard** plays without one, and the keys work on the practice screen too.
3. Run `npm test` before you open a pull request. Say which movements you tried in front of a camera, and roughly how old the player was: thresholds that suit an adult often miss a small child.
4. Everything the child sees or hears is in Indonesian. [DESIGN.md](DESIGN.md) gives the reason for each choice on screen; add yours when you change one.
5. Never commit API keys, camera pictures, or the names and voices of real children.

New to the code? The table above shows where things are. `js/motion.js` decides what counts as a movement, and `js/game.js` holds the rules.

## Licence

The code, the 3D models and their scripts, and the orchestra music are under the [MIT licence](LICENSE). These parts are not:

- `vendor/`: Three.js (MIT), MediaPipe and its pose models (Apache 2.0) and the Grenze fonts (SIL Open Font License) keep their own licences, which lie next to them.
- `assets/audio/*.mp3`: made with [elevenlabs.io](https://elevenlabs.io) on its free plan. That plan allows no commercial use and asks for this credit wherever the recordings are published.

The names, story and designs are the game's own and belong to no book, film or existing brand. They have not been checked by a lawyer. Do that, and clear the rights to the recordings, before using the game commercially.
