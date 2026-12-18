// Wspólne rozpoznawanie pozy (MediaPipe Pose Landmarker), działa w przeglądarce.
const LOCAL = location.hostname === 'localhost';
const MP = {
  lib: 'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.21/vision_bundle.mjs',
  loader: 'mp/vision_wasm_internal.js',
  wasm: LOCAL ? 'mp/vision_wasm_internal.wasm' : '/_blob/60eaf554a14ed3dfe9e00fefb9c2cb63',
  model: LOCAL ? 'mp/pose.zip' : '/_blob/2af30d42404001a227e5479c25e5a3c3', // pose_landmarker_lite.task w ZIP bez kompresji
};
let landmarker = null, loading = null;
export async function getLandmarker() {
  if (landmarker) return landmarker;
  loading ||= (async () => {
    const [{ PoseLandmarker }, zip] = await Promise.all([import(MP.lib), fetch(MP.model).then(r => { if (!r.ok) throw new Error('model ' + r.status); return r.arrayBuffer(); })]);
    const dv = new DataView(zip), size = dv.getUint32(18, true), start = 30 + dv.getUint16(26, true) + dv.getUint16(28, true);
    return PoseLandmarker.createFromOptions({ wasmLoaderPath: new URL(MP.loader, location.href).href, wasmBinaryPath: new URL(MP.wasm, location.href).href }, { baseOptions: { modelAssetBuffer: new Uint8Array(zip, start, size), delegate: 'CPU' }, runningMode: 'IMAGE', numPoses: 1 });
  })();
  try { landmarker = await loading; } catch (e) { loading = null; throw e; }
  return landmarker;
}
// Szkielet do rysowania: pary punktów.
export const BONES = [[11, 12], [11, 13], [13, 15], [12, 14], [14, 16], [11, 23], [12, 24], [23, 24], [23, 25], [25, 27], [27, 29], [29, 31], [27, 31], [24, 26], [26, 28], [28, 30], [30, 32], [28, 32], [0, 11], [0, 12]];
