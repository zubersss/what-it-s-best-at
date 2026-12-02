// Terrain manager: selects quadtree nodes every frame, keeps the fixed chunk pool filled
// through the workers, and re-bases chunk meshes to the camera (floating origin).
import * as THREE from 'three';
import { CONFIG } from '../config.js';
import { Node } from './quadtree.js';
import { ChunkPool, INSTANCE_FLOATS } from './chunkPool.js';
import { WorkerPool } from './workerPool.js';
import { makeTerrainMaterial, makeTerrainShared, setTerrainSurface, setDemList, DETAIL_TILE, DETAIL_PERIOD } from './terrainMaterial.js';
import { makeDetailTexture, makeStrataTexture } from './surfaceTextures.js';
import { FACES, dirToFace } from './cubeSphere.js';
import { RIVER_STRIDE } from './height/dem.js';
import { TileRings, mosaicBox } from './tiles/tileRings.js';
import { compileDeform, distanceTo, reachAt, reachUpTo, resolveDeform, refineDeform, plainDeform, floorOf, RESOLVED } from './height/deform.js';

const _focus = new THREE.Vector3(), _vel = new THREE.Vector3();
const _rel = new THREE.Vector3(), _sphere = new THREE.Sphere(), _m = new THREE.Matrix4(), _p = new THREE.Matrix4();
const FADE_MS = 600;       // how long a new chunk takes to settle from its parent's look into its own
// The powers' deformations (height/deform.js; Terrain.deform): the patches a deformation touches
// are built again and land together, when the whole set is ready or after DEFORM_WAIT_MS, at most
// DEFORM_BURST in a frame (Terrain.deformBurst: the governor may take fewer); the log of changes
// answers deformedSince for DEFORM_LOG of them.
const DEFORM_WAIT_MS = 1500, DEFORM_BURST = 48, DEFORM_LOG = 256;
const STALE_SUN = Object.freeze([]);       // a patch's baked shadow is out of date (not baked for any Sun)

export class Terrain {
  constructor(world, rasters, hs, renderer) {
    this.world = world; this.hs = hs; this.renderer = renderer;
    this.radius = world.radius;
    this.maxLevel = world.terrain.maxLevel;
    this.relief = world.terrain.maxAltitude - world.terrain.minAltitude;
    const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1);
    white.needsUpdate = true;
    this.textures = { detail: makeDetailTexture(256), strata: makeStrataTexture(world.surface.strata), white, albedo: null, relief: null };
    this.shared = makeTerrainShared(world, this.textures);
    this.pool = new ChunkPool(renderer, (pool) => makeTerrainMaterial(this.shared, pool));
    this.group = this.pool.mesh;
    const count = Math.max(1, Math.min(CONFIG.WORKERS, (navigator.hardwareConcurrency || 2) - 1));
    this.epoch = 0;                    // bumped on every world switch; stale worker replies are dropped
    this.workers = new WorkerPool(count, this._initMessage(world, rasters));
    this.roots = FACES.map((_, f) => new Node(f, 0, 0, 0, null, hs, this.relief));
    this.frame = 0;
    this.drawList = []; this.wanted = [];
    this.ready = [];                               // built chunks waiting for their turn to be uploaded
    this.readyShadows = [];                        // re-baked shadows waiting for the next frame
    // Map tiles that arrive while the game runs (terrain/tiles): each arrival is a region
    // whose ground must be built again from the better data.
    this.ringSerial = 0; this.regions = []; this.lost = 0; this.ringBoxes = []; this.readyRefresh = []; this.staleData = 0;
    this.ringTex = null;
    // The powers' deformations: a serial bumped at each change, a log of where they changed the
    // ground (deformedSince), the deepest floor any of them made (the horizon cull), and the
    // patches built again for them (_refreshDeforms).
    this.deformSerial = 0; this.deformLog = []; this.deformLost = 0; this.deepest = world.terrain.minAltitude;
    this.readyDeform = []; this.deformInFlight = 0; this.deformPending = 0; this.deformWaiting = 0; this._deformWaitAt = 0;
    this.deformBurst = DEFORM_BURST;               // (lowered by the governor: a set lands over more frames, a frame takes in fewer)
    this.tiles = new TileRings({ onElevation: (slot, raster) => this.setRing(slot, raster), onPicture: (name, pic) => this.setRingPicture(name, pic) });
    this.lodScale = 1;
    this.maxChunks = CONFIG.MAX_RENDER_CHUNKS;     // lowered by the governor's terrain steps
    this.uploads = 0;                              // chunks uploaded since the app last read it
    this.splitIn = CONFIG.SPLIT_FACTOR; this.splitOut = CONFIG.SPLIT_FACTOR_OFFSCREEN;
    this.frustum = new THREE.Frustum(); this.wideFrustum = new THREE.Frustum();
    this.farDistance = 1e6;
    this.buildMs = 0; this.built = 0;
    this.idleFrames = 0;
    this.gpuBytes = this.pool.gpuBytes + 256 * 256 * 4 * 4 / 3 + 4096 * 2048 * 4 * 4 / 3 + 4096 * 4096 * 4 / 3;      // + one global albedo map (RGBA8) and one slope map (R8)
    this._cam = new THREE.Vector3(); this._camDir = [0, 0, 1]; this._focusDir = [0, 0, 1]; this._focusAlt = 0; this._focus = null; this.dest = null;
    this.loadAlbedoMap(world);
    this.loadReliefMap(world);
    this.tiles.setWorld(world); this.worldAt = performance.now(); this.ringAt = [];
    this._tellDeforms(hs);
  }

  _initMessage(world, rasters) {
    return {
      type: 'init', world,
      rasters: rasters.map((r) => ({ ...r, data: undefined, buffer: r.data.buffer })),
      cfg: { GRID: CONFIG.GRID, NORMAL_RES: CONFIG.NORMAL_RES, SHADOW_RES: CONFIG.SHADOW_RES },
    };
  }

  // Replaces the planet: every chunk slot is released, the workers load the new height
  // source, the surface palette changes. The GPU pool itself is reused as is.
  setWorld(world, rasters, hs) {
    this.epoch++;
    // (the world being left keeps its height source for a while, App.worldData: without the
    // mosaics, which the workers will not have either if the traveller comes back)
    for (let k = 0; k < this.ringBoxes.length; k++) this.hs.setRing(k, null);
    this.hs.setCover?.(null);
    this.world = world; this.hs = hs;
    this.radius = world.radius; this.maxLevel = world.terrain.maxLevel;
    this.relief = world.terrain.maxAltitude - world.terrain.minAltitude;
    setTerrainSurface(this.shared, world);
    this.textures.strata.dispose();
    this.textures.strata = makeStrataTexture(world.surface.strata);
    this.shared.tStrata.value = this.textures.strata;
    this.loadAlbedoMap(world);
    this.loadReliefMap(world);
    const pool = this.pool;
    pool.free.length = 0;
    for (let i = 0; i < pool.slots.length; i++) { pool.slots[i].node = null; pool.free.push(i); }
    pool.setCount(0);
    this.roots = FACES.map((_, f) => new Node(f, 0, 0, 0, null, hs, this.relief));
    this.drawList.length = 0; this.wanted.length = 0; this.ready.length = 0; this.readyShadows.length = 0; this._bakeSun = null;
    this.regions.length = 0; this.ringBoxes.length = 0; this.readyRefresh.length = 0; this.staleData = 0; this.ringWet = [];
    this.setRingPicture('colour', null);
    this.tiles.setWorld(world); this.worldAt = performance.now(); this.ringAt = [];
    this.lodScale = 1; this.idleFrames = 0;
    this.workers.reinit(this._initMessage(world, rasters));
    // (the deformations of the world being left are its own: the log starts again, and whatever
    // asked before this is out of date; the new world's are handed over by the powers, setDeforms)
    this.deformLog.length = 0; this.deformLost = this.deformSerial; this.readyDeform.length = 0;
    this.deformInFlight = 0; this.deformPending = 0; this.deformWaiting = 0; this._deformWaitAt = 0;
    this.refineQueue = null; this.dryOut = null;
    this._tellDeforms(hs);
    this._deepestOf();
  }

  // The world's global brightness / colour map (surface.albedoMap), if it has one. Only
  // the current world's map is kept on the GPU; until it arrives the palette is used alone.
  loadAlbedoMap(world) {
    const def = world.surface.albedoMap, u = this.shared;
    if (this.textures.albedo) { this.textures.albedo.dispose(); this.textures.albedo = null; }
    u.tAlbedo.value = this.textures.white; u.uAlbedoMap.value.w = 0;
    this.tint = null;
    this.albedoBusy = !!def;
    if (!def) return;
    const epoch = this.epoch;
    loadMap(def.url, (tex) => {
      if (epoch !== this.epoch) { tex.dispose(); return; }
      tex.colorSpace = def.encoding === 'srgb' ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      tex.flipY = false;                    // row 0 (north) at v = 0, as the shader expects
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
      tex.anisotropy = 4;
      this.textures.albedo = tex; u.tAlbedo.value = tex;
      u.uAlbedoMap.value.set(1 / def.mean[0], 1 / def.mean[1], 1 / def.mean[2], def.strength ?? 1);
      u.uAlbedoChroma.value = def.chroma ?? 1;
      u.uAlbedoShift.value = def.lon0 === -180 ? 0.5 : 0;
      u.uAlbedoSteep.value = def.steep ?? 1;
      const rad = Math.PI / 180;      // latFade: [from, to] degrees of latitude over which the map hands back to the palette
      if (def.latFade) u.uAlbedoFade.value.set(Math.sin(def.latFade[0] * rad), Math.sin(def.latFade[1] * rad)); else u.uAlbedoFade.value.set(2, 3);
      tex.needsUpdate = true; this.renderer.initTexture(tex);       // to the GPU now, between frames
      this.tint = makeTintGrid(tex.image, def);
      this.albedoBusy = false;
    }, () => { this.albedoBusy = false; });
  }

  // The albedo map's tint at a place (planet-centred position), as the terrain shader
  // applies it: for the things that lie on the ground there. (1, 1, 1) without a map.
  tintAt(pos, out) {
    const t = this.tint;
    if (!t) return out.set(1, 1, 1);
    const r = pos.length(), u = (Math.atan2(pos.y, pos.x) / (2 * Math.PI) + 1 + this.shared.uAlbedoShift.value) % 1, v = Math.acos(Math.max(-1, Math.min(1, pos.z / r))) / Math.PI;
    const x = u * t.w - 0.5, y = Math.max(0, Math.min(t.h - 1, v * t.h - 0.5)), x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const xa = (x0 + t.w) % t.w, xb = (x0 + 1) % t.w, ya = y0, yb = Math.min(t.h - 1, y0 + 1), d = t.data;
    for (let c = 0; c < 3; c++) {
      const top = d[(ya * t.w + xa) * 3 + c] * (1 - fx) + d[(ya * t.w + xb) * 3 + c] * fx, bot = d[(yb * t.w + xa) * 3 + c] * (1 - fx) + d[(yb * t.w + xb) * 3 + c] * fx;
      out.setComponent(c, top * (1 - fy) + bot * fy);
    }
    return out;
  }

  // The world's slope map (surface.reliefMap): relief shading from far away, where the
  // chunks' own normal maps are far coarser than the screen (see terrainMaterial.js).
  // A greyscale image twice as tall as wide, uploaded as one channel (R8).
  loadReliefMap(world) {
    const def = world.surface.reliefMap, u = this.shared;
    if (this.textures.relief) { this.textures.relief.dispose(); this.textures.relief = null; }
    u.tRelief.value = this.textures.white; u.uRelief.value.x = 0;
    this.reliefBusy = !!def;
    if (!def) return;
    setDemList(u, world);
    const epoch = this.epoch;
    loadMap(def.url, (src) => {
      if (epoch !== this.epoch) { src.dispose(); return; }
      // The file holds the east slope in its top half and the north slope in its bottom half
      // (one grey picture: two maps in the colours of one JPEG leak into each other). On the
      // GPU the two are one texel, east in red and north in green, so that the ground's
      // shader reads both at once: it asked four times a pixel (two levels of each half) on
      // all the ground seen from the air, and asks twice now. Packed here, half at a time.
      const img = src.image, W = img.width, H = img.height >> 1, rg = new Uint8Array(W * H * 2);
      {
        const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        for (let half = 0; half < 2; half++) {
          ctx.drawImage(img, 0, half * H, W, H, 0, 0, W, H);
          const px = ctx.getImageData(0, 0, W, H).data;
          for (let i = 0, n = W * H; i < n; i++) rg[i * 2 + half] = px[i * 4];
        }
        canvas.width = canvas.height = 0;
      }
      src.dispose(); img.close?.();
      const tex = new THREE.DataTexture(rg, W, H, THREE.RGFormat, THREE.UnsignedByteType);
      tex.colorSpace = THREE.NoColorSpace;
      tex.flipY = false;
      tex.wrapS = THREE.RepeatWrapping; tex.wrapT = THREE.ClampToEdgeWrapping;
      tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.generateMipmaps = true;
      this.textures.relief = tex; u.tRelief.value = tex;
      const rad = Math.PI / 180;
      u.uRelief.value.set(def.strength ?? 1, Math.PI * world.radius / (W / 2), W, 0);
      const f = def.latFade || [80, 88];
      u.uReliefFade.value.set(Math.sin(f[0] * rad), Math.sin(f[1] * rad));
      tex.needsUpdate = true; this.renderer.initTexture(tex);
      this.reliefBusy = false;
    }, () => { this.reliefBusy = false; });
  }

  // Height above datum of the ground as it is drawn at unit direction d: the finest live
  // chunk there, its triangles, and its morph toward its parent (camDist: metres from the
  // camera). The terrain mesh carries less detail than the height function wherever a
  // coarser chunk is drawn (while finer ones load, far away, or on a governor step), so
  // anything that must stand on the ground the player sees asks here. null: none loaded.
  drawnHeight(d, camDist) {
    const uv = this._uvDH || (this._uvDH = [0, 0]);
    let node = null;
    for (let f = 0; f < 6; f++) if (dirToFace(f, d[0], d[1], d[2], uv) && Math.abs(uv[0]) <= 1 && Math.abs(uv[1]) <= 1) { node = this.roots[f]; break; }
    if (!node) return null;
    let live = node.slot >= 0 ? node : null;
    while (node.children && node.childrenLive) {
      const half = node.size / 2;
      node = node.children[(uv[1] >= node.b0 + half ? 2 : 0) + (uv[0] >= node.a0 + half ? 1 : 0)];
      if (node.slot >= 0) live = node; else break;
    }
    if (!live) return null;
    const s = this.pool.slots[live.slot], hv = s.verts, hd = s.morph, G = CONFIG.GRID, V = G + 1;
    const x = Math.min(G - 1e-6, Math.max(0, (uv[0] - live.a0) / live.size * G)), y = Math.min(G - 1e-6, Math.max(0, (uv[1] - live.b0) / live.size * G));
    const i = Math.floor(x), j = Math.floor(y), fx = x - i, fy = y - j;
    const m0 = CONFIG.MORPH_START;
    const k = Math.max(Math.min(1, Math.max(0, (camDist / s.morphX - m0) / (0.96 - m0))), s.fade);
    const at = (ii, jj) => { const o = jj * V + ii; return hv[o * 4 + 3] + hd[o] * k; };
    const a = at(i, j), b = at(i + 1, j), c = at(i, j + 1), dd = at(i + 1, j + 1);
    // the two triangles of a cell split along its (i, j)-(i+1, j+1) diagonal (buildIndices)
    return fx >= fy ? a + (b - a) * fx + (dd - b) * fy : a + (c - a) * fy + (dd - c) * fx;
  }

  get loadedCount() { return CONFIG.CHUNK_POOL - this.pool.free.length; }
  get queueLength() { return this.wanted.length + this.workers.busy + this.ready.length; }
  get idle() { return this.idleFrames > 3 && !this.albedoBusy && !this.reliefBusy && !this.tiles.busy; }

  // sunDir: THREE.Vector3 (planet-fixed); sunHalf: the Sun's angular radius in radians.
  update(rig, aspect, sunDir, sunHalf) {
    this.frame++;
    const before = this.now || 0;
    this.now = performance.now();
    // Finished chunks go to the GPU a few per frame, not all at once: about one per 60th
    // of a second of frame time (so one at 60 fps, two at 30, and no limit that matters
    // when frames take a second each in a software renderer).
    // `pace` (the governor, when frames are late only while terrain arrives): 1 = one a
    // frame whatever the queue, 2 = one every other frame.
    // (All uploads happen here, at the start of a frame's work and before any of its
    // drawing: never in the middle of a render pass. See chunkPool.js.)
    if (this.readyShadows.length) {
      for (const r of this.readyShadows) {
        const n = r.node;
        // (a shadow baked before a deformation that the patch has since been built again for is older
        // than what it has; so is one asked for before a build of it that has landed since)
        if (n.slot < 0 || n.dead || (r.ask || 0) < (n.deformBuilt || 0) || (r.seq || 0) < (n.landedSeq || 0)) continue;
        this.pool.uploadShadow(n.slot, r.shadow); this.rebakes = (this.rebakes || 0) + 1;
        n.shadowSun = (n.shadowDirty || 0) > (r.ask || 0) ? STALE_SUN : r.sun;
      }
      this.readyShadows.length = 0;
    }
    if (this.ready.length && !(this.pace === 2 && this.frame % 2)) {
      const budget = this.pace ? 1 : Math.max(1, Math.min(8, Math.round((this.now - before) / 16.7))) + (this.ready.length > 6 ? 1 : 0);
      for (let k = 0; k < budget && this.ready.length; k++) { const r = this.ready.shift(); this._upload(r.node, r.res, r.seq); }
    }
    // Ground built again from better maps goes up in bursts: a dozen at once, twice a
    // second. (A frame that takes in ground can be late on a phone whether it takes one
    // patch or ten: the cost is the frame's, not the patch's. One at a time, a hundred
    // patches were a hundred late frames.)
    if (this.readyRefresh.length && (this.readyRefresh.length >= 12 || this.now - (this._burstAt || 0) > 500)) {
      this._burstAt = this.now;
      for (let k = 0; k < 16 && this.readyRefresh.length; k++) this._uploadRefresh(this.readyRefresh.shift());
    }
    // Ground built again for a power's deformation lands as one set (a patch built again beside
    // one not yet, across a crater's wall 100 m high, would be a hole in the ground): once nothing
    // of the set is still on its way, or after DEFORM_WAIT_MS, nearest first.
    if (this.readyDeform?.length) {
      if (!this._deformWaitAt) this._deformWaitAt = this.now;
      if ((!(this.deformWaiting > 0) && !(this.deformInFlight > 0)) || this.now - this._deformWaitAt > DEFORM_WAIT_MS) {
        this.readyDeform.sort((a, b) => a.node.dist - b.node.dist);
        for (let k = 0, n = this.deformBurst || DEFORM_BURST; k < n && this.readyDeform.length; k++) this._uploadDeform(this.readyDeform.shift());
        if (!this.readyDeform.length) this._deformWaitAt = 0;
      }
    }
    this._setSun(sunDir, sunHalf);
    const cam = this._cam.copy(rig.pos), R = this.radius;
    const camLen = cam.length();
    this._camDir[0] = cam.x / camLen; this._camDir[1] = cam.y / camLen; this._camDir[2] = cam.z / camLen;
    this._camAlt = camLen - R;
    // Where the ground should be ready before the traveller gets there: the end of a GO
    // trip (this.dest, set by the app), or the place three seconds ahead at this speed.
    // Patches are built for that place as well as for the camera's (_preload), and the map
    // rings look ahead too.
    const vel = this._velocity(cam), speed = vel.length();
    let focus = null;
    if (this.dest) focus = _focus.copy(this.dest);
    else if (speed > 8) { focus = _focus.copy(cam).addScaledVector(vel, 3); const low = camLen - rig.agl + 2; if (focus.length() < low) focus.setLength(low); }
    this._focus = focus;
    if (focus) { const fl = focus.length(); this._focusDir[0] = focus.x / fl; this._focusDir[1] = focus.y / fl; this._focusDir[2] = focus.z / fl; this._focusAlt = fl - R; }
    this.tiles.update(cam, this._camAlt, vel, this.dest);
    // (the lowest the ground can be: the world's lowest, or the deepest floor a power has dug)
    const Ro = R + Math.min(this.world.terrain.minAltitude, this.deepest ?? Infinity);
    this._Ro2 = Ro * Ro;
    this._horizonCam = Math.sqrt(Math.max(0, camLen * camLen - this._Ro2));

    // Culling frusta (rotation only: the camera is the origin).
    _m.makeRotationFromQuaternion(rig.camera.quaternion).invert();
    _p.makePerspective(...this._persp(rig.fov, aspect));
    this.frustum.setFromProjectionMatrix(_p.multiply(_m));
    _p.makePerspective(...this._persp(Math.min(150, rig.fov * 1.15 + 8), aspect));
    this.wideFrustum.setFromProjectionMatrix(_p.multiply(_m));

    // Telephoto needs detail further away; fewer chunks are in view, so the budget holds.
    const zoom = Math.min(6, Math.tan(CONFIG.DEFAULT_FOV * Math.PI / 360) / Math.tan(rig.fov * Math.PI / 360));
    const hx = Math.min(1, Math.max(0, Math.log(Math.max(1, rig.agl) / CONFIG.SPACE_BOOST_FROM) / Math.log(CONFIG.SPACE_BOOST_ALT / CONFIG.SPACE_BOOST_FROM))), space = 1 + (CONFIG.SPLIT_SPACE_BOOST - 1) * hx * hx;
    this.splitIn = CONFIG.SPLIT_FACTOR * this.lodScale * Math.max(1, zoom, space);
    this.splitOut = CONFIG.SPLIT_FACTOR_OFFSCREEN;

    this.drawList.length = 0; this.wanted.length = 0; this.visited = 0;
    for (const root of this.roots) this._visit(root);

    // Draw list: nearest first (early-z), capped.
    const list = this.drawList;
    list.sort((a, b) => a.dist - b.dist);
    // Budget feedback with a wide dead zone: changing the LOD scale re-tiles everything,
    // so it must not hunt around the cap.
    if (list.length > this.maxChunks || this.stalled) this.lodScale *= 0.97;
    else if (list.length < this.maxChunks * 0.84 && this.lodScale < 1 && this.wanted.length === 0) this.lodScale = Math.min(1, this.lodScale * 1.01);
    if (list.length > this.maxChunks) list.length = this.maxChunks;

    // One instance per drawn chunk, nearest first (the vertex shader's notes in
    // terrainMaterial.js say what the sixteen numbers are).
    const slots = this.pool.slots, I = this.pool.instances;
    let far = 1000, fading = 0;
    for (let i = 0, o = 0; i < list.length; i++, o += INSTANCE_FLOATS) {
      const n = list[i], s = slots[n.slot], par = n.parent, hasPar = !!par && par.slot >= 0;
      n.drawnAt = this.frame; if (par) par.drawnAt = this.frame;          // (see _refresh)
      const x = n.center.x - cam.x, y = n.center.y - cam.y, z = n.center.z - cam.z;
      s.morphX = par ? this.splitIn * par.edge : 1e15;
      // A chunk that has just taken over from its parent starts out looking exactly like
      // it and settles into its own detail over FADE_MS. (Shading morphs toward the
      // parent's maps: they stay loaded while its children are.)
      let fade = 0;
      if (hasPar) { const t = (this.now - par.liveAt) / FADE_MS; if (t < 1) { fade = 1 - t * t * (3 - 2 * t); fading++; } }
      s.fade = fade;
      I[o] = x; I[o + 1] = y; I[o + 2] = z; I[o + 3] = s.morphX;
      I[o + 4] = n.center.x; I[o + 5] = n.center.y; I[o + 6] = n.center.z; I[o + 7] = fade;
      I[o + 8] = s.detail[0]; I[o + 9] = s.detail[1]; I[o + 10] = s.detail[2]; I[o + 11] = n.slot;
      I[o + 12] = hasPar ? par.slot : -1; I[o + 13] = n.ix & 1 ? 0.5 : 0; I[o + 14] = n.iy & 1 ? 0.5 : 0; I[o + 15] = n.face;
      far = Math.max(far, Math.sqrt(x * x + y * y + z * z) + n.radius);
    }
    this.pool.setCount(list.length);
    this.fading = fading;
    this.farDistance = far;

    this.stalled = false;
    this._refineDeforms();
    this._refreshDeforms();
    { const st = this.deformStats; if (st && st.landed < 0 && !this.deformBusy) { st.landed = this.now - st.at; st.frames = this.frame - st.frame; } }
    this._dispatch();
    this._refresh();
    this._rebakeShadows();
    // Idle = nothing left to build, or nothing more can be built (pool exhausted).
    this.idleFrames = (this.workers.busy === 0 && this.ready.length === 0 && this.readyRefresh.length === 0 && this.staleData === 0 && this.staleShadows === 0 && this.readyShadows.length === 0 && this.fading === 0 && !(this.deformPending > 0) && !(this.readyDeform?.length) && (this.wanted.length === 0 || this.stalled)) ? this.idleFrames + 1 : 0;
    if (this.frame % 240 === 0) for (const root of this.roots) this._prune(root);
  }

  // The Sun the land's own shadow is baked for (_bakeSun): one for every patch. It moves on
  // only when the Sun of the moment has left it by SHADOW_REBAKE_DEG, and then every patch
  // drawn, and every parent a drawn patch blends into, is baked again for it, nearest first
  // (_rebakeShadows); a patch built or built again meanwhile is baked for it too, not for the
  // Sun of the moment. Baked for the Sun of the moment, as they were, a patch made while
  // walking disagreed with its neighbours by up to the degree they wait for (a seam: at a
  // Sun 19.5 degrees up the shadow of a 50 m rise moves 7.9 m a degree), and a parent no
  // longer drawn kept the Sun of when it was.
  _setSun(sunDir, sunHalf) {
    const s = this._sun = [sunDir.x, sunDir.y, sunDir.z], b = this._bakeSun; this._sunHalf = sunHalf;
    if (!b || b[0] * s[0] + b[1] * s[1] + b[2] * s[2] < Math.cos(CONFIG.SHADOW_REBAKE_DEG * Math.PI / 180)) this._bakeSun = s;
  }

  _persp(fovDeg, aspect) {
    const near = 0.1, top = near * Math.tan(fovDeg * Math.PI / 360), right = top * aspect;
    return [-right, right, top, -top, near, 1e9];
  }

  _visibility(node) {
    _rel.subVectors(node.center, this._cam);
    const cd = _rel.length();
    const rn = this.radius + node.maxH;
    if (cd - node.radius > this._horizonCam + Math.sqrt(Math.max(0, rn * rn - this._Ro2))) return 0;
    _sphere.center.copy(_rel); _sphere.radius = node.radius;
    if (!this.wideFrustum.intersectsSphere(_sphere)) return 0;
    return this.frustum.intersectsSphere(_sphere) ? 2 : 1;
  }

  _visit(node) {
    node.lastVisit = this.frame; this.visited++;
    const vis = this._visibility(node);
    const d = node.distanceTo(this._cam, this._camDir, this._camAlt, this.radius);
    node.dist = d;
    const f = vis > 0 ? this.splitIn : this.splitOut;
    let split = false;
    if (node.level < this.maxLevel && d < f * node.edge) {
      split = true;
      if (!node.children) node.split(this.hs, this.relief);
      node.lastSplit = this.frame;
      let ready = true;
      for (const c of node.children) {
        c.lastVisit = this.frame;        // keeps loaded children alive while their siblings are still building
        if (c.slot >= 0) continue;
        ready = false;
        if (!c.loading) { c.prio = (this._visibility(c) > 0 ? 0 : 1000) + d / node.edge + c.level * 0.01; this.wanted.push(c); }
      }
      if (ready) {
        if (!node.childrenLive) { node.childrenLive = true; node.liveAt = this.now; }   // the moment they take over
        for (const c of node.children) this._visit(c);
        return;
      }
    }
    node.childrenLive = false;
    if (node.slot >= 0) { if (vis === 2) this.drawList.push(node); if (this._focus && !split) this._preload(node); }
    else if (!node.loading) { node.prio = -1; this.wanted.push(node); }
  }

  // A drawn patch the camera does not need finer: would the place ahead (this._focus)? Then
  // its children are built now and kept, without being drawn: when the traveller arrives
  // they are there. They are asked for after everything the camera itself needs, and kept
  // up to date with the maps like drawn ground.
  _preload(node) {
    if (node.level >= this.maxLevel) return;
    const d = node.distanceTo(this._focus, this._focusDir, this._focusAlt, this.radius);
    if (d >= this.splitIn * node.edge) return;
    if (!node.children) node.split(this.hs, this.relief);
    node.lastSplit = this.frame;
    for (const c of node.children) {
      c.lastVisit = this.frame;
      if (c.slot >= 0) { c.drawnAt = this.frame; c.dist = 1e7 + d; this._preload(c); }
      else if (!c.loading) { c.prio = 500 + d / node.edge + c.level * 0.01; this.wanted.push(c); }
    }
  }

  // The traveller's velocity (m/s, the world's axes), from where the camera was a frame
  // ago: smoothed, and a jump is not speed.
  _velocity(cam) {
    const l = this._lastCam || (this._lastCam = { p: cam.clone(), t: this.now, v: new THREE.Vector3() });
    const dt = (this.now - l.t) / 1000;
    if (dt > 0.001) {
      _vel.subVectors(cam, l.p).divideScalar(dt);
      if (_vel.length() * dt > 0.02 * this.radius || dt > 1) l.v.set(0, 0, 0); else l.v.lerp(_vel, Math.min(1, dt * 4));
      l.p.copy(cam); l.t = this.now;
    }
    return l.v;
  }

  _dispatch() {
    if (!this.wanted.length || !this.workers.idle) return;
    // Map tiles on their way for a place that has none yet (the start, a jump, the end of a
    // fast trip): the fine ground waits for them a moment instead of being built from the
    // coarse maps and then built again.
    if ((this.tiles.busy && this.now - this.worldAt < 5000) || this.tiles.catchingUp) this.wanted = this.wanted.filter((n) => n.level <= 7);
    if (!this.wanted.length) return;
    this.wanted.sort((a, b) => a.prio - b.prio);
    let k = 0;
    while (this.workers.idle && k < this.wanted.length) {
      const node = this.wanted[k++];
      const slot = this._reserveSlot();
      if (slot < 0) { if (node.prio < 400 || node.prio >= 1000) this.stalled = true; break; }          // (ground built ahead of need does not count as running out)
      node.loading = true; node.reserved = slot;
      node.shadowSun = this._bakeSun; node.serial = this.ringSerial; node.box = null; node.deformAsk = this.deformSerial || 0;
      const epoch = this.epoch, seq = this._jobSeq(node);
      this.workers.run({ type: 'chunk', face: node.face, level: node.level, ix: node.ix, iy: node.iy, sun: this._bakeSun, sunHalf: this._sunHalf })
        .then((res) => { if (epoch === this.epoch) this._onChunk(node, res, seq); })
        .catch((e) => { if (epoch === this.epoch) { node.loading = false; this.pool.free.push(node.reserved); } console.error(e); });
    }
    this.wanted.splice(0, k);
  }

  // Re-bakes the baked shadows of drawn chunks, and of the parents they blend into, that were
  // baked for another Sun than the baking Sun (_setSun). Nearest first; chunk builds always
  // take priority (they ran above).
  _rebakeShadows() {
    this.staleShadows = 0;
    if (!this.workers.idle && this.frame % 4) return;
    const sun = this._bakeSun;
    for (const drawn of this.drawList) {
      for (let node = drawn, k = 0; k < 2 && node; node = drawn.parent, k++) {
        // (a parent counts while it is loaded: the shader blends a child into its map)
        if (k && (node.slot < 0 || node.dead)) continue;
        const s = node.shadowSun;
        if (node.shadowBusy || !s || s === sun) continue;
        this.staleShadows++;
        if (!this.workers.idle) continue;
        node.shadowBusy = true;
        // (seq: the number of the last build of it asked for before this bake; see _jobSeq)
        const want = sun, epoch = this.epoch, n = node, ask = this.deformSerial || 0, seq = n.jobSeq || 0;
        this.workers.run({ type: 'shadow', face: n.face, level: n.level, ix: n.ix, iy: n.iy, sun: want, sunHalf: this._sunHalf })
          .then((res) => { n.shadowBusy = false; if (epoch === this.epoch && n.slot >= 0 && !n.dead) this.readyShadows.push({ node: n, shadow: res.shadow, sun: want, ask, seq }); })
          .catch((e) => { n.shadowBusy = false; console.error(e); });
      }
    }
  }

  _reserveSlot() {
    const pool = this.pool;
    if (pool.free.length) return pool.free.pop();
    let best = -1, bestVisit = this.frame - 20;      // never evict anything used in the last few frames
    for (let i = 0; i < pool.slots.length; i++) {
      const n = pool.slots[i].node;
      if (!n || n.level === 0 || n.lastVisit >= bestVisit) continue;
      if (n.children && n.children.some((c) => c.slot >= 0 || c.loading)) continue;
      best = i; bestVisit = n.lastVisit;
    }
    if (best < 0) return -1;
    const s = pool.slots[best];
    s.node.slot = -1; s.node = null;
    return best;
  }

  // --- map tiles round the traveller (terrain/tiles/tileRings.js) --------------------------
  // An elevation ring arrives, moves or goes: the height code here and in every worker
  // takes it, and the ground it changes is marked to be built again.
  setRing(slot, raster) {
    this.hs.setRing(slot, raster);
    // (the ring's waterfalls, for what is drawn of them from afar: water/falls.js)
    (this.ringFalls || (this.ringFalls = []))[slot] = raster && raster.water && raster.water.falls ? { zoom: raster.zoom, tx: raster.tx, ty: raster.ty, width: raster.width, falls: raster.water.falls } : null;
    // (posted without a transfer list: each worker gets its own copy)
    this.workers.tell(() => [{ type: 'ring', slot, raster: raster ? { width: raster.width, height: raster.height, zoom: raster.zoom, tx: raster.tx, ty: raster.ty, buffer: raster.data.buffer, water: raster.water, waterOnly: raster.waterOnly } : null }]);
    const now = raster ? mosaicBox(raster.zoom, raster.tx, raster.ty, raster.width / 256) : null, old = this.ringBoxes[slot] || null;
    if (now) now.margin = 46 / 256 * 360 / 2 ** raster.zoom;          // the feathered edge, in degrees
    this.ringBoxes[slot] = now; (this.ringAt || (this.ringAt = []))[slot] = this.ringSerial + 1;
    // Where the mosaic has water (a coarse grid, cells of 16 pixels): a mosaic's rivers and
    // lakes are worked out afresh each time, from whatever the coarser mosaic said then, so
    // ground that holds water is built again even where the heights themselves did not change.
    const oldWet = (this.ringWet || (this.ringWet = []))[slot] || null;
    let nowWet = null;
    if (raster && raster.water) {
      const W = raster.width, G = W >> 4, grid = new Uint8Array(G * G), wt = raster.water, sg = wt.segs;
      for (let o = 0; o < sg.length; o += RIVER_STRIDE) {
        const pad = (Math.max(sg[o + 6], sg[o + 7]) * 2.2 + 12) / 25 + 1;        // (pixels, generously: banks included)
        const x0 = Math.max(0, Math.floor((Math.min(sg[o], sg[o + 2]) - pad) / 16)), x1 = Math.min(G - 1, Math.floor((Math.max(sg[o], sg[o + 2]) + pad) / 16));
        const y0 = Math.max(0, Math.floor((Math.min(sg[o + 1], sg[o + 3]) - pad) / 16)), y1 = Math.min(G - 1, Math.floor((Math.max(sg[o + 1], sg[o + 3]) + pad) / 16));
        for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) grid[y * G + x] = 1;
      }
      if (wt.lake) for (let y = 0; y < W; y += 4) for (let x = 0; x < W; x += 4) if (wt.lake[y * W + x]) grid[(y >> 4) * G + (x >> 4)] = 1;
      nowWet = { grid, G, n: 2 ** raster.zoom, tx: raster.tx, ty: raster.ty };
    }
    this.ringWet[slot] = nowWet;
    // (finer water over a cut or a plane resolved before it came: its water asked again there, one
    // record a frame: _refineDeforms)
    if (raster && raster.water) this.refineQueue = (this.hs.deforms || []).filter((r) => r._probe);
    this.regions.push({ serial: ++this.ringSerial, old, now, slot, oldWet, nowWet, waterOnly: !!(raster && raster.waterOnly) });
    // (lost: the last change forgotten that changed heights; ground built before it has missed it)
    if (this.regions.length > 10) { const gone = this.regions.shift(); if (!gone.waterOnly) this.lost = gone.serial; }
  }

  // A picture ring (the land's colour): one texture the ground shader reads by place.
  setRingPicture(name, pic) {
    if (name !== 'colour') return;
    const u = this.shared;
    // what grows there (classes and canopy heights), for the workers that place the trees
    const c = pic && pic.cover ? { cls: pic.cover.cls.buffer, tall: pic.cover.tall.buffer, closed: pic.cover.closed.buffer, width: pic.width, zoom: pic.zoom, tx: pic.tx, ty: pic.ty } : null;
    this.workers.tell(() => [{ type: 'cover', cover: c }]);
    // (here too: the grass asks the main thread's height code what grows at a place)
    this.hs.setCover?.(pic && pic.cover ? { cls: pic.cover.cls, tall: pic.cover.tall, closed: pic.cover.closed, width: pic.width, zoom: pic.zoom, tx: pic.tx, ty: pic.ty } : null);
    this.coverSerial = c ? (this.coverSerial || 0) + 1 : 0;
    if (this.ringTex) { this.ringTex.dispose(); this.ringTex = null; }
    if (!pic) { u.tRingColour.value = this.textures.white; u.uRingColour.value.w = 0; return; }
    const tex = new THREE.DataTexture(pic.data, pic.width, pic.width, THREE.RGBAFormat, THREE.UnsignedByteType);
    let w = pic.width; tex.mipmaps = [{ data: pic.data, width: w, height: w }, ...pic.mips.map((d) => (w >>= 1, { data: d, width: w, height: w }))];
    tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.generateMipmaps = false;
    tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4;
    tex.wrapS = tex.wrapT = THREE.ClampToEdgeWrapping; tex.needsUpdate = true;
    this.renderer.initTexture(tex);                 // to the GPU now, between frames
    this.ringTex = tex; u.tRingColour.value = tex;
    const n = 2 ** pic.zoom, tiles = pic.width / 256;
    // x: longitude of the left edge in turns; y: Mercator Y of the top edge (radians);
    // z: 1 / the mosaic's width in turns (its height in Mercator radians is 2 pi times less)
    u.uRingColour.value.set(pic.tx / n - 0.5, Math.PI * (1 - 2 * pic.ty / n), n / tiles, 1);
  }

  // --- the powers' deformations (height/deform.js; docs/briefs/powers.md, section 6.C) ------------
  // One more deformation (a record of powers/scars.js, as Scars.deform returned it): where water
  // floods it and how deep it goes are worked out once, here, from the ground as it is now
  // (written into the record: rec.flood, rec.low), then the page's height function takes it (the
  // walker, the aim, everything placed on the ground ask it at once) and every worker is told
  // before any job sent after this. The patches it touches are built again (nearest first, the set
  // landing together), and the land's shadow is baked again down-Sun of it. Returns the record.
  deform(rec) {
    if (!rec || !this.hs?.addDeform) return rec;
    resolveDeform(this.hs, rec, this.world);
    const gone = this.hs.addDeform(rec);                 // (beyond the pool the oldest springs back)
    const msg = { type: 'deform', rec: plainDeform(rec) };
    this.workers.tell(() => [msg]);
    this._deformChanged(gone ? [rec, gone] : [rec]);
    return rec;
  }

  // A deformation's water worked out in a worker (the Cleave asks it on its rise, a second before it
  // strikes; the powers ask every other record before it goes in: Powers._putIn. Worked out on the page it
  // was 1 to 16 ms in one frame). The job waits behind a running one if every worker is busy (runQueued: the
  // terrain keeps them all building after a cut). True once asked (or resolved); the answer is written on
  // the record when it comes, unless the record was resolved meanwhile (deform() resolves on the page
  // whatever is not resolved by then).
  resolveAsync(rec) {
    if (!rec || (rec.flood !== undefined && rec.low !== undefined)) return true;
    if (rec._asking) return true;
    if (!this.workers) return false;
    const msg = { type: 'resolve', rec: plainDeform(rec) }, epoch = this.epoch;
    const job = this.workers.runQueued ? this.workers.runQueued(msg) : this.workers.run(msg);
    if (!job) return false;
    rec._asking = true;
    job.then((r) => {
      rec._asking = false;
      if (epoch !== this.epoch || !r.res || (rec.flood !== undefined && rec.low !== undefined)) return;
      for (const k of RESOLVED) if (r.res[k] !== undefined) rec[k] = r.res[k];
    }, () => { rec._asking = false; });
    return true;
  }

  // The whole list at once (a world's record handed back after a hand-over, or cleared): every
  // patch that one of the old or the new list touches is built again.
  setDeforms(list) {
    list = list || [];
    if (!this.hs?.setDeforms) return;
    const old = this.hs.deforms;
    // (the same records in the same order: nothing to do; after a hand-over setWorld has told the workers)
    if (old.length === list.length && old.every((r, i) => r === list[i])) { this._deepestOf(); return; }
    for (const r of list) if (r.flood === undefined || r.low === undefined) resolveDeform(this.hs, r, this.world);
    this.hs.setDeforms(list);
    this.workers.tell(() => [{ type: 'deform', list: list.map(plainDeform) }]);
    const keep = new Set(list), changed = [...old.filter((r) => !keep.has(r)), ...list.filter((r) => !old.includes(r))];
    if (changed.length) this._deformChanged(changed);
    else this._deepestOf();
  }

  // Has a deformation newer than `serial` (a value of this.deformSerial read before) changed the
  // ground within `radius` metres of `centre` ([x, y, z] or a Vector3, planet metres)? For what is
  // placed on the ground (trees, rocks, grass): placed again there, and only there.
  deformedSince(serial, centre, radius = 0) {
    if (!(this.deformSerial > serial)) return false;
    if (!(serial >= this.deformLost)) return true;           // (older than what the log remembers)
    const x = centre.x ?? centre[0], y = centre.y ?? centre[1], z = centre.z ?? centre[2], l = Math.hypot(x, y, z) || 1;
    for (let i = this.deformLog.length - 1; i >= 0; i--) {
      const e = this.deformLog[i];
      if (e.serial <= serial) break;
      if (e.all || distanceTo(e.it, x / l, y / l, z / l) < radius + e.reach) return true;
    }
    return false;
  }

  // Ground on screen still waiting to be built again for a deformation (screenshot mode waits on it).
  get deformBusy() { return this.deformPending > 0 || this.readyDeform.length > 0 || this.deformInFlight > 0; }

  // The page's list to every worker (a new world, or workers just made: they start with none).
  _tellDeforms(hs) {
    const list = hs?.deforms || [];
    if (list.length) this.workers.tell(() => [{ type: 'deform', list: list.map(plainDeform) }]);
  }

  // A cut's or a plane's water asked again where finer water has come over its line since it was
  // resolved (refineDeform; a ring arriving fills the queue, setRing): one record a frame. Changed, the
  // record goes to every worker again, the ground it touches is built again, and a river it is now seen
  // to cross runs dry below it: the new 'dry' records wait in dryOut for the powers (Powers.update),
  // which keep the world's record of them. (Resolved from afar, a cleave across a brook stayed dry for
  // good; resolved beside it, it filled: where the traveller stood when it was cast decided.)
  _refineDeforms() {
    const q = this.refineQueue;
    if (!q || !q.length || !this.hs?.deforms) return;
    const rec = q.shift(), list = this.hs.deforms;
    if (!list.includes(rec)) return;
    const res = refineDeform(this.hs, rec, this.world);
    if (!res || !res.changed) return;
    this.hs.setDeforms(list);                        // (its flooded stretches compiled again; the order kept)
    this.workers.tell(() => [{ type: 'deform', list: list.map(plainDeform) }]);
    this._deformChanged([rec]);
    if (res.dry.length) { this.dryOut = (this.dryOut || []).concat(res.dry); if (this.dryOut.length > 16) this.dryOut.splice(0, this.dryOut.length - 16); }
  }

  // The deepest floor any deformation has made (for the horizon cull), never under the world's floor.
  _deepestOf() {
    let d = this.world.terrain.minAltitude;
    for (const r of this.hs?.deforms || []) if (typeof r.low === 'number' && r.low < d) d = r.low;
    this.deepest = Math.max(d, floorOf(this.world));
  }

  // These records have changed the ground: the log, the patches to build again, the shadows.
  _deformChanged(recs) {
    const R = this.radius, floor = floorOf(this.world), its = [];
    for (const r of recs) { const it = compileDeform(r, R, floor); if (it) its.push(it); }
    if (!its.length) return;
    const serial = ++this.deformSerial;
    if (its.length > 64) this.deformLog.push({ serial, all: true });
    // (how far it changed the ground for what is placed on it: at any detail up to 64 m, the trees' and the rocks' and the grass's)
    else for (const it of its) this.deformLog.push({ serial, it, reach: Math.max(reachAt(it, 0) * 1.2, reachUpTo(it, 64)) + 2 });
    while (this.deformLog.length > DEFORM_LOG) this.deformLost = this.deformLog.shift().serial;
    const sun = this._bakeSun, slots = this.pool.slots;
    let drawn = 0;
    for (let i = 0; i < slots.length; i++) {
      const n = slots[i].node;
      if (!n || n.dead) continue;
      let touched = false, shade = false;
      for (const it of its) {
        if (this._touches(it, n)) { touched = true; break; }
        if (!shade && sun && this._downSun(it, n, sun)) shade = true;
      }
      // (built again: its own shadow comes with it; drawn, it counts as waiting at once)
      if (touched) { n.deformStale = serial; if (n.drawnAt >= this.frame - 2) { this.deformPending++; drawn++; } }
      // (only its shadow: the land between it and the Sun has changed)
      else if (shade) { n.shadowDirty = serial; n.shadowSun = STALE_SUN; }
    }
    this._deepestOf();
    // (what it took, for the read-out and scripts/cut-ground-time.mjs: from the change to the last drawn
    // patch it touched built again and landed; ms of the workers' building)
    this.deformStats = { at: this.now, frame: this.frame, drawn, built: 0, ms: 0, landed: -1, frames: -1 };
  }

  // Does a deformation change the ground of this patch (at the patch's own detail)?
  _touches(it, n) {
    const reach = reachAt(it, 2 * n.edge / CONFIG.NORMAL_RES);
    if (reach <= 0) return false;
    const c = n.center, l = c.length() || 1;
    return distanceTo(it, c.x / l, c.y / l, c.z / l) < reach + n.radius + 0.05 * n.edge + 2;
  }

  // Can the change throw a shadow on this patch, or take one away from it? It lies between the
  // patch and the Sun, no further than a ray from the lowest ground there can be rises to the
  // changed ground's height (the land may fall away down-Sun: a patch far below sees the change
  // as a high wall), within the shadow rays' range.
  _downSun(it, n, sun) {
    const R = this.radius, seg = it.mx !== undefined, rec = it.rec;
    const cx = seg ? it.mx : it.qx, cy = seg ? it.my : it.qy, cz = seg ? it.mz : it.qz, cl = Math.hypot(cx, cy, cz);
    const ux = cx / cl, uy = cy / cl, uz = cz / cl, mu = sun[0] * ux + sun[1] * uy + sun[2] * uz;
    if (mu < -0.05) return false;                                     // (night there: all shadow anyway)
    const range = this.world.terrain.shadowRange ?? 150000;
    const len = (p) => (p ? Math.hypot(p[0] ?? p.x, p[1] ?? p.y, p[2] ?? p.z) - R : 0);
    const high = (seg ? Math.max(len(rec.a), len(rec.b)) : len(rec.at)) + (it.raise || 0);
    const drop = Math.max(0, high - Math.min(this.world.terrain.minAltitude, this.deepest ?? Infinity)) + it.dz + 50;
    const tanE = mu / Math.sqrt(Math.max(1e-6, 1 - mu * mu)), L = Math.min(range, drop / Math.max(0.02, tanE));
    let hx = sun[0] - ux * mu, hy = sun[1] - uy * mu, hz = sun[2] - uz * mu; const hl = Math.hypot(hx, hy, hz);
    if (hl < 1e-6) return false;                                      // (the Sun straight overhead: shadows fall under things)
    hx /= hl; hy /= hl; hz /= hl;
    const c = n.center, l = c.length() || 1, k = R / l;
    const rx = c.x * k - ux * R, ry = c.y * k - uy * R, rz = c.z * k - uz * R;
    const along = -(rx * hx + ry * hy + rz * hz);
    const sx = uy * hz - uz * hy, sy = uz * hx - ux * hz, sz = ux * hy - uy * hx, across = Math.abs(rx * sx + ry * sy + rz * sz);
    // (how far it reaches as the rays see it: at the patch's own detail near by, at the rays' coarser
    // one far off. Faded out at the patch's own detail, it is faded at every coarser one, and no ray
    // of the patch's bake reads a height finer than that (shadowBake.js: 2 x edge / NORMAL_RES at
    // the least): its shadow cannot change. Without this every far patch the change's line down-Sun
    // crossed was baked again for each small crater of a firestorm.)
    const own = reachAt(it, 2 * n.edge / CONFIG.NORMAL_RES);
    if (own <= 0) return false;
    const reach = Math.max(own, reachAt(it, 0.12 * Math.max(0, along))) + (seg ? it.half : 0) + n.radius;
    return along > -reach && along < L + reach && across < reach;
  }

  // A patch just built or built again: did a deformation reach the workers after it was asked for?
  // Then it is built again (it touches the patch), or its shadow baked again (it lies up-Sun).
  _deformCheck(n) {
    const b = n.deformBuilt || 0;
    if (!(this.deformSerial > b)) return;
    if (b < (this.deformLost || 0)) { n.deformStale = this.deformSerial; return; }
    const sun = this._bakeSun;
    for (let i = this.deformLog.length - 1; i >= 0; i--) {
      const e = this.deformLog[i];
      if (e.serial <= b) break;
      if (e.all || this._touches(e.it, n)) { n.deformStale = this.deformSerial; return; }
      if (sun && this._downSun(e.it, n, sun)) { n.shadowDirty = Math.max(n.shadowDirty || 0, e.serial); n.shadowSun = STALE_SUN; }
    }
  }

  // Builds again, nearest first, the patches on screen (and the parents they blend into) that a
  // deformation has touched since they were built. Before any other job: a crater at the
  // traveller's feet is the most visible change there is. Loaded patches not on screen wait until
  // they are drawn; patches not loaded are built right when they are asked for.
  _refreshDeforms() {
    this.deformPending = 0; this.deformWaiting = 0;
    if (!this.deformSerial) return;
    const slots = this.pool.slots, list = this._defList || (this._defList = []);
    list.length = 0;
    for (let i = 0; i < slots.length; i++) {
      const n = slots[i].node;
      if (!n || n.dead || !(n.deformStale > (n.deformBuilt || 0)) || !(n.drawnAt >= this.frame - 2)) continue;
      this.deformPending++;
      // (not while a build of it is on its way, nor when one for the latest change waits to land)
      if (!n.refreshBusy && !(n.deformAsked >= n.deformStale)) list.push(n);
    }
    if (!list.length) return;
    list.sort((a, b) => a.dist - b.dist);
    let k = 0;
    for (; k < list.length && this.workers.idle; k++) {
      const node = list[k], epoch = this.epoch, sun = this._bakeSun, ask = this.deformSerial;
      const job = this.workers.run({ type: 'chunk', face: node.face, level: node.level, ix: node.ix, iy: node.iy, sun, sunHalf: this._sunHalf });
      if (!job) break;
      // (it sees every map ring told to the workers so far, as well: up to date for those too)
      node.refreshBusy = true; node.serial = this.ringSerial; node.deformAsked = ask; this.deformInFlight++;
      const seq = this._jobSeq(node);
      job.then((res) => {
        node.refreshBusy = false;
        if (epoch !== this.epoch) return;
        this.deformInFlight--;
        if (node.slot >= 0 && !node.dead) this.readyDeform.push({ node, res, sun, ask, seq }); else node.deformAsked = 0;
      }).catch((e) => { node.refreshBusy = false; node.deformAsked = 0; if (epoch === this.epoch) this.deformInFlight--; console.error(e); });
    }
    this.deformWaiting = list.length - k;
  }

  // A patch built again for a deformation takes its old place (unless a build of it asked for
  // later has landed first: see _jobSeq).
  _uploadDeform(r) {
    const node = r.node, res = r.res;
    if (node.slot < 0 || node.dead || r.ask < (node.deformBuilt || 0) || !this._newest(node, r.seq)) return;
    this.pool.upload(node.slot, res);
    this.uploads++;
    node.center.set(res.center[0], res.center[1], res.center[2]);
    node.radius = res.radius; node.minH = res.minH; node.maxH = res.maxH;
    node.shadowSun = (node.shadowDirty || 0) > r.ask ? STALE_SUN : r.sun; node.box = null;
    node.deformBuilt = r.ask; this._deformCheck(node);
    this.buildMs += res.ms; this.built++;
    const st = this.deformStats; if (st && st.landed < 0) { st.built++; st.ms += res.ms; }
  }

  // Does ground built at `node.serial` lie where a later ring changed the heights?
  _stale(node) {
    const ser = node.serial || 0;
    let box = node.box;
    if (!box) {
      const c = node.center, len = c.length(), a = Math.min(90, node.radius / len * 57.3 * 1.2);
      const lat = Math.asin(Math.max(-1, Math.min(1, c.z / len))) * 57.29577951, lon = Math.atan2(c.y, c.x) * 57.29577951;
      box = node.box = { lat, lon, a, al: a / Math.max(0.05, Math.cos(Math.min(89, Math.abs(lat) + a) / 57.29577951)) };
    }
    const off = (b) => { const d = box.lon - (b.lon0 + b.lon1) / 2; return Math.abs(d - 360 * Math.round(d / 360)); };
    const touches = (b) => !!b && off(b) <= (b.lon1 - b.lon0) / 2 + box.al && box.lat - box.a <= b.lat0 && box.lat + box.a >= b.lat1;
    const inside = (b) => !!b && off(b) <= (b.lon1 - b.lon0) / 2 - b.margin - box.al && box.lat + box.a <= b.lat0 - b.margin && box.lat - box.a >= b.lat1 + b.margin;
    // (built before the oldest change still remembered: it has missed some, so it is stale)
    if (ser < (this.lost || 0)) return true;
    for (const g of this.regions) {
      if (g.serial <= ser) continue;
      if (!touches(g.old) && !touches(g.now)) continue;
      // (a ring that brings water only changes the ground only where its water is)
      if (g.waterOnly) { if (this._wet(g.oldWet, box) || this._wet(g.nowWet, box)) return true; continue; }
      // (well inside a finer ring that was there before and still is: that one decides the heights)
      let under = false;
      for (let k = g.slot + 1; k < this.ringBoxes.length && !under; k++) under = inside(this.ringBoxes[k]) && (this.ringAt[k] || 0) < g.serial && (this.ringAt[k] || 0) <= ser;
      if (under) continue;
      // well inside both: the same heights as before, unless there is water here
      if (inside(g.old) && inside(g.now) && !this._wet(g.oldWet, box) && !this._wet(g.nowWet, box)) continue;
      return true;
    }
    return false;
  }

  // Is there water (a mosaic's coarse grid of it, see setRing) inside a patch's box?
  _wet(w, box) {
    if (!w) return false;
    const px = (lon) => { let t = (lon + 180) / 360 * w.n - w.tx; t -= w.n * Math.floor(t / w.n); return t * 16; };           // grid cells from the mosaic's left edge
    const py = (lat) => ((1 - Math.asinh(Math.tan(Math.max(-85, Math.min(85, lat)) * Math.PI / 180)) / Math.PI) / 2 * w.n - w.ty) * 16;
    const xc = px(box.lon), half = box.al / 360 * w.n * 16 + 1, y0 = Math.floor(py(box.lat + box.a)) - 1, y1 = Math.floor(py(box.lat - box.a)) + 1;
    for (let y = Math.max(0, y0); y <= Math.min(w.G - 1, y1); y++) for (let x = Math.max(0, Math.floor(xc - half)); x <= Math.min(w.G - 1, Math.floor(xc + half)); x++) if (w.grid[y * w.G + x]) return true;
    return false;
  }

  // Builds stale ground again, nearest first, when a worker has nothing newer to do.
  // Only once the maps on their way have all arrived, and only the ground that is on screen
  // (with the parents its shape leans on): a place's three rings arrive one after another,
  // and building after each of them built the same ground three times over, and four times
  // as many patches as were drawn (600 builds for 85 patches; on a phone every one that
  // comes in is a frame that can be late, and they came in for a minute on end). Ground
  // that is loaded but not on screen stays stale and is built again when it is drawn.
  _refresh() {
    this.staleData = 0;
    if (!this.ringSerial) return;
    const slots = this.pool.slots;
    // (ten seconds at most: maps that keep coming, on a steady flight, must not keep old ground for ever)
    if (!this.tiles.busyElevation) this._heldSince = this.now;
    const hold = this.tiles.busyElevation && this.now - (this._heldSince || 0) < 10000;
    let first = true;
    for (;;) {
      let best = null;
      for (let i = 0; i < slots.length; i++) {
        const n = slots[i].node;
        if (!n || n.dead || n.refreshBusy || (n.serial || 0) >= this.ringSerial || !(n.drawnAt >= this.frame - 2)) continue;
        if (!this._stale(n)) { n.serial = this.ringSerial; continue; }
        if (first) this.staleData++;
        if (!best || n.dist < best.dist) best = n;
      }
      first = false;
      if (!best || hold || !this.workers.idle) return;
      const node = best, epoch = this.epoch, serial = this.ringSerial, sun = this._bakeSun, ask = this.deformSerial || 0;
      // (it counts as up to date from now on: its new build is on the way, and asking again
      // while that waits to be uploaded built the same ground over and over)
      node.refreshBusy = true; node.serial = serial; this.staleData--;
      const seq = this._jobSeq(node);
      this.workers.run({ type: 'chunk', face: node.face, level: node.level, ix: node.ix, iy: node.iy, sun, sunHalf: this._sunHalf })
        .then((res) => { node.refreshBusy = false; if (epoch === this.epoch && node.slot >= 0 && !node.dead) this.readyRefresh.push({ node, res, serial, sun, ask, seq }); })
        .catch((e) => { node.refreshBusy = false; console.error(e); });
    }
  }

  // A worker has finished a chunk: queue it for upload (see update).
  _onChunk(node, res, seq) { this.ready.push({ node, res, seq }); }

  // Every build of a patch asked of the workers is numbered, and only the newest asked for that
  // has landed counts: builds land out of order (a deformation's set waits up to DEFORM_WAIT_MS
  // for its last patch, ground built again for a moved map ring goes up in bursts), and the one
  // asked for later saw every map ring and deformation the earlier one did. Landing after it, the
  // earlier one put back ground without the new ring's river, for good: node.serial already said
  // the newer ring was in. (A patch's first build is never older than anything: nothing else is
  // asked for a patch until it is in a slot.)
  _jobSeq(node) { return node.jobSeq = (node.jobSeq || 0) + 1; }
  // Is a build numbered seq newer than the patch's latest landed? Then it counts as landed.
  _newest(node, seq = 0) {
    if (seq < (node.landedSeq || 0)) return false;
    node.landedSeq = seq;
    return true;
  }

  // Ground built again from better maps takes its old place (unless a build of it asked for later
  // has landed first).
  _uploadRefresh(r) {
    const node = r.node, res = r.res;
    // (built before a deformation the patch has since been built again for: older than what it has)
    if (node.slot < 0 || node.dead || (r.ask || 0) < (node.deformBuilt || 0) || !this._newest(node, r.seq)) return;
    this.pool.upload(node.slot, res);
    this.uploads++;
    node.center.set(res.center[0], res.center[1], res.center[2]);
    node.radius = res.radius; node.minH = res.minH; node.maxH = res.maxH;
    node.shadowSun = (node.shadowDirty || 0) > (r.ask || 0) ? STALE_SUN : r.sun; node.box = null;
    node.deformBuilt = r.ask || 0; this._deformCheck(node);
    this.buildMs += res.ms; this.built++;
  }

  _upload(node, res, seq = 0) {
    node.loading = false;
    const si = node.reserved; node.reserved = -1;
    if (node.dead) { this.pool.free.push(si); return; }
    node.landedSeq = Math.max(node.landedSeq || 0, seq);
    this.pool.upload(si, res);
    this.uploads++;
    const s = this.pool.slots[si];
    s.node = node; node.slot = si;
    node.center.set(res.center[0], res.center[1], res.center[2]);
    node.radius = res.radius; node.minH = res.minH; node.maxH = res.maxH;
    // Detail-texture coordinates: computed in doubles so they stay exact at planet scale.
    const K = (Math.PI * this.radius / 4) / DETAIL_TILE;
    // (modulo DETAIL_PERIOD whole tiles, not one: see terrainMaterial.js)
    const frac = (x) => ((x % DETAIL_PERIOD) + DETAIL_PERIOD) % DETAIL_PERIOD;
    s.detail[0] = frac(node.a0 * K); s.detail[1] = frac(node.b0 * K); s.detail[2] = node.size * K;
    s.morphX = 1e15; s.fade = 0;
    // (a deformation told to the workers after this patch was asked for is not in it)
    node.deformBuilt = node.deformAsk || 0; this._deformCheck(node);
    this.buildMs += res.ms; this.built++;
  }

  // Drops node objects of branches nobody has asked for in a while (keeps the tree bounded).
  _prune(node) {
    if (!node.children) return false;
    let busy = false;
    for (const c of node.children) { if (this._prune(c)) busy = true; if (c.slot >= 0 || c.loading) busy = true; }
    if (!busy && node.lastSplit < this.frame - 600) {
      const kill = (n) => { n.dead = true; if (n.children) n.children.forEach(kill); };
      node.children.forEach(kill);
      node.children = null;
    }
    return busy;
  }
}

// A world map as a texture, decoded off the main thread (a 4096-wide JPEG decoded at its
// first draw call was most of the hitch on arriving at a world).
function loadMap(url, onLoad, onError) {
  const loader = new THREE.ImageBitmapLoader();
  loader.setOptions({ imageOrientation: 'none', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  loader.load(import.meta.env.BASE_URL + url, (bitmap) => onLoad(new THREE.Texture(bitmap)), undefined, onError);
}

// A small copy of the albedo map on the CPU, already turned into the tint the shader
// applies (relative to the map's mean, colour differences and strength as configured).
function makeTintGrid(image, def, w = 512, h = 256) {
  const canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(image, 0, 0, w, h);
  const px = ctx.getImageData(0, 0, w, h).data, data = new Float32Array(w * h * 3);
  const lin = def.encoding === 'srgb' ? (c) => (c <= 0.04045 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)) : (c) => c;
  const chroma = def.chroma ?? 1, strength = def.strength ?? 1;
  for (let i = 0; i < w * h; i++) {
    // (the things that lie on the ground are near it: the map's range applies, as in the
    // terrain shader near the ground; see albedoRange in terrainMaterial.js)
    const [r, g, b] = albedoRange(lin(px[i * 4] / 255) / def.mean[0], lin(px[i * 4 + 1] / 255) / def.mean[1], lin(px[i * 4 + 2] / 255) / def.mean[2], def.range), grey = (r + g + b) / 3;
    data[i * 3] = 1 + (grey + (r - grey) * chroma - 1) * strength;
    data[i * 3 + 1] = 1 + (grey + (g - grey) * chroma - 1) * strength;
    data[i * 3 + 2] = 1 + (grey + (b - grey) * chroma - 1) * strength;
    if (def.latFade) {
      const lat = Math.abs(90 - (Math.floor(i / w) + 0.5) / h * 180), x = Math.min(1, Math.max(0, (lat - def.latFade[0]) / (def.latFade[1] - def.latFade[0]))), k = 1 - x * x * (3 - 2 * x);
      for (let c = 0; c < 3; c++) data[i * 3 + c] = 1 + (data[i * 3 + c] - 1) * k;
    }
  }
  return { w, h, data };
}

// The same as albedoRange in terrainMaterial.js (keep the two alike).
function albedoRange(r, g, b, range) {
  if (!range || range[1] <= 0) return [r, g, b];
  const L = Math.max((r + g + b) / 3, 1e-4), lo = range[0], hi = range[1], a = lo + (hi - lo) * 0.15, k = lo + (hi - lo) * 0.7;
  let x = L;
  if (x > k) x = hi - (hi - k) * Math.exp(-(x - k) / (hi - k));
  if (x < a) x = lo + (a - lo) * Math.exp(-(a - x) / (a - lo));
  const trust = Math.min(x / L, L / x), t2 = trust * trust;
  return [x * (1 + (r / L - 1) * t2), x * (1 + (g / L - 1) * t2), x * (1 + (b / L - 1) * t2)];
}
