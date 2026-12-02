// Handing buffers to the GPU between frames. three hands a changed buffer over at the first draw
// that uses it, which is inside a picture's pass: on a phone's tile-based GPU in the middle of the
// picture (the big benchmark of build 9d85940: 27 to 38 such uploads a frame at Haven's ship and
// wall stops, the far forest's tiles 430 KB a frame among them). Rendering a scene of stand-ins (the
// same geometries, a material that is never drawn) before the frame's first pass makes three hand
// them over then: nothing is drawn, and at the real draw the buffers are up to date.
//   uploadProxy(geometry)   once, for a geometry whose buffers change (one of those sharing them is enough)
//   markUpload()            after flagging a buffer (needsUpdate)
//   flushUploads()          between frames: App.frame calls it before the frame's first pass
import * as THREE from 'three';

const UPLOAD_SCENE = new THREE.Scene();
const UPLOAD_CAMERA = new THREE.PerspectiveCamera();
const NEVER_DRAWN = new THREE.MeshBasicMaterial({ visible: false });
const UPLOAD = { renderer: null, dirty: false, flushes: 0 };
export function uploadProxy(geometry) {
  const m = new THREE.Mesh(geometry, NEVER_DRAWN);
  m.frustumCulled = false; m.matrixAutoUpdate = false;
  UPLOAD_SCENE.add(m);
  return m;
}
export function setUploadRenderer(r) { if (r && !UPLOAD.renderer) UPLOAD.renderer = r; }
export function markUpload() { UPLOAD.dirty = true; }
// Hands over every changed buffer now. False when nothing is waiting or no renderer is known yet.
export function flushUploads() {
  if (!UPLOAD.dirty || !UPLOAD.renderer) return false;
  UPLOAD.dirty = false; UPLOAD.flushes++;
  UPLOAD.renderer.render(UPLOAD_SCENE, UPLOAD_CAMERA);
  return true;
}
export const uploadStats = () => ({ flushes: UPLOAD.flushes, proxies: UPLOAD_SCENE.children.length });
