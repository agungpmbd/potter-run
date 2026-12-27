// Runs MediaPipe Pose away from the main thread, so tracking never stalls the picture.
import './no-logging.js';
import { FilesetResolver, PoseLandmarker } from '../vendor/mediapipe/vision_bundle.mjs';

let landmarker = null, model = 'full', people = 1, cost = 0, frames = 0, switching = false;

const WASM = new URL('../vendor/mediapipe/wasm', import.meta.url).href;
let factory = null;

async function create(delegate) {
  // MediaPipe uses its loader once and then drops it. Keeping it makes a second start possible,
  // for the lighter model or for a computer without a usable graphics card.
  if (!factory) { await import(`${WASM}/vision_wasm_module_internal.js`); factory = self.ModuleFactory; }
  self.ModuleFactory = factory;
  const files = await FilesetResolver.forVisionTasks(WASM, true);
  return PoseLandmarker.createFromOptions(files, {
    baseOptions: { modelAssetPath: new URL(`../vendor/models/pose_landmarker_${model}.task`, import.meta.url).href, delegate },
    // MediaPipe picks a canvas by the browser's name. It takes Chrome on an iPad for an old Safari and
    // asks for a page, which a worker does not have. So it gets one from us.
    canvas: new OffscreenCanvas(1, 1),
    runningMode: 'VIDEO',
    numPoses: people,
    minPoseDetectionConfidence: 0.5,
    minPosePresenceConfidence: 0.5,
    minTrackingConfidence: 0.5,
  });
}

// The tracker in use keeps working until the new one is ready.
async function load() {
  const old = landmarker;
  let delegate = 'GPU';
  try {
    landmarker = await create('GPU');
  } catch {
    if (model === 'full') model = 'lite';
    landmarker = await create('CPU');
    delegate = 'CPU';
  }
  old?.close();
  return delegate;
}

self.onmessage = async ({ data }) => {
  if (data.type === 'load') {
    people = data.people;
    try {
      const delegate = await load();
      cost = frames = 0;
      postMessage({ type: 'ready', delegate, model });
    } catch (err) {
      postMessage({ type: 'failed', message: String(err?.message ?? err) });
    }
    return;
  }
  const { bitmap, t } = data;
  let poses = [];
  if (landmarker) {
    const start = performance.now();
    try {
      const result = landmarker.detectForVideo(bitmap, t);
      poses = result.landmarks.map((lm) => lm.map(({ x, y, z, visibility }) => ({ x, y, z, visibility })));
    } catch (err) {
      postMessage({ type: 'warning', message: String(err?.message ?? err) });
    }
    const ms = performance.now() - start;
    if (frames > 15) cost = cost * 0.95 + ms * 0.05; // the first frames include warming up
    // Too slow on this laptop: move to the lighter model once.
    if (++frames > 90 && cost > 48 && model === 'full' && !switching) {
      switching = true;
      model = 'lite';
      load().catch((err) => { model = 'full'; postMessage({ type: 'warning', message: String(err?.message ?? err) }); });
    }
  }
  bitmap.close();
  postMessage({ type: 'poses', poses, t, cost, model });
};
