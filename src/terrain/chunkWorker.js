// Worker entry: owns a HeightSource and builds chunks on request.
import { createHeightSource } from './height/heightSource.js';
import { ChunkBuilder } from './chunkBuilder.js';
import { ShadowBaker } from './shadowBake.js';
import { treeBlock, treeTile } from '../life/treeBlock.js';
import { landShadow, tileGrid } from '../life/treeLandShade.js';
import { rockBlock, rockVis } from '../rocks/rockBlock.js';
import { grassJob } from '../life/grassSample.js';
import { flowerTable } from '../life/grassRules.js';
import { resolveDeform, RESOLVED } from './height/deform.js';

let hs = null, builder = null, baker = null, flowers = null, worldDef = null;

self.onmessage = (ev) => {
  const m = ev.data;
  try {
    if (m.type === 'init') {
      const rasters = m.rasters.map((r) => ({ ...r, data: new Int16Array(r.buffer) }));
      hs = createHeightSource(m.world, rasters);
      baker = new ShadowBaker(hs, m.cfg, m.world);
      builder = new ChunkBuilder(hs, m.cfg, baker);
      flowers = flowerTable(m.world.life?.flowers, m.world.life?.trees?.line || null);
      worldDef = m.world;
      self.postMessage({ type: 'ready' });
    } else if (m.type === 'ring') {
      // (no reply: jobs sent after this message are built with the new ring)
      hs.setRing(m.slot, m.raster ? { ...m.raster, data: new Int16Array(m.raster.buffer) } : null);
    } else if (m.type === 'deform') {
      // (no reply, as 'ring': the powers' deformations, the whole list or one more; every job
      // sent after this message is built with it: terrain/height/deform.js, Terrain.deform)
      if (m.list) hs.setDeforms(m.list); else if (m.rec) hs.addDeform(m.rec);
    } else if (m.type === 'cover') {
      hs.setCover(m.cover ? { ...m.cover, cls: new Uint8Array(m.cover.cls), tall: new Uint8Array(m.cover.tall), closed: new Uint8Array(m.cover.closed) } : null);
    } else if (m.type === 'trees') {
      const b = treeBlock(hs, m.bi, m.bj, m.spacing, m.deg, m.salt), vis = landShadow(hs, baker, b, m.sun, m.sunHalf, 0);
      self.postMessage({ type: 'trees', id: m.id, origin: b.origin, count: b.count, trees: b.trees.buffer, vis: vis.buffer }, [b.trees.buffer, vis.buffer]);
    } else if (m.type === 'rocks') {
      // (the far rocks of one tile, with the land's shadow on each: rocks/farRocks.js)
      const b = rockBlock(hs, m.level, m.li, m.bi, m.bj), vis = rockVis(baker, b.origin, b.off, b.count, m.sun, m.sunHalf);
      self.postMessage({ type: 'rocks', id: m.id, origin: b.origin, count: b.count, bound: b.bound, off: b.off.buffer, quat: b.quat.buffer, scale: b.scale.buffer, shape: b.shape.buffer, misc: b.misc.buffer, seen: b.seen.buffer, vis: vis.buffer }, [b.off.buffer, b.quat.buffer, b.scale.buffer, b.shape.buffer, b.misc.buffer, b.seen.buffer, vis.buffer]);
    } else if (m.type === 'rockvis') {
      const vis = rockVis(baker, m.origin, m.off, m.count, m.sun, m.sunHalf);
      self.postMessage({ type: 'rockvis', id: m.id, vis: vis.buffer }, [vis.buffer]);
    } else if (m.type === 'treeTile') {
      // A square of tree blocks in one job, a band of ranks of it: the far forest.
      const t0 = performance.now();
      const b = treeTile(hs, m.ti, m.tj, m.blocks, m.spacing, m.lo, m.hi);
      // Whether the land's own shadow lies on each tree (a mountain between it and the Sun):
      // asked on a grid over the tile, at crown height, and read off between its points.
      // Far trees are beyond every shadow map, and without this they stood sunlit on
      // hillsides that were in shade.
      // (and how much sunlight the ground at each tree's feet takes by its slope: its shadow lies there)
      const lit = new Float32Array(b.count), vis = landShadow(hs, baker, b, m.sun, m.sunHalf, tileGrid(m.blocks), lit);
      self.postMessage({ type: 'treeTile', id: m.id, origin: b.origin, count: b.count, ms: performance.now() - t0, trees: b.trees.buffer, vis: vis.buffer, lit: lit.buffer }, [b.trees.buffer, vis.buffer, lit.buffer]);
    } else if (m.type === 'chunk') {
      const t0 = performance.now();
      const c = builder.build(m.face, m.level, m.ix, m.iy, m.sun, m.sunHalf);
      c.type = 'chunk'; c.id = m.id; c.ms = performance.now() - t0;
      self.postMessage(c, [c.verts.buffer, c.morph.buffer, c.normals.buffer, c.shadow.buffer]);
    } else if (m.type === 'shadow') {
      // Re-bake of an existing chunk after the Sun moved.
      const t0 = performance.now();
      const shadow = baker.bakeChunk(m.face, m.level, m.ix, m.iy, m.sun, m.sunHalf, null);
      self.postMessage({ type: 'shadow', id: m.id, shadow, ms: performance.now() - t0 }, [shadow.buffer]);
    } else if (m.type === 'air') {
      const map = baker.bakeAir(m.center, m.east, m.north, m.extent, m.n, m.sun);
      self.postMessage({ type: 'air', id: m.id, map }, [map.buffer]);
    } else if (m.type === 'resolve') {
      // A deformation's water worked out here, off the page's frame (Terrain.resolveAsync; height/deform.js
      // resolveDeform, the page's own rule on the same list and rings): what it writes on the record.
      const t0 = performance.now(), rec = m.rec;
      resolveDeform(hs, rec, worldDef);
      self.postMessage({ type: 'resolve', id: m.id, ms: performance.now() - t0, res: Object.fromEntries(RESOLVED.map((k) => [k, rec[k]])) });
    } else if (m.type === 'grass') {
      // Places of the grass's tables a power's deformation reached, by the page's own rule (life/grass.js,
      // _askWorkers): four numbers and a flora a place.
      const t0 = performance.now(), r = grassJob(hs, flowers, m);
      self.postMessage({ type: 'grass', id: m.id, data: r.data, flora: r.flora, ms: performance.now() - t0 }, [r.data, r.flora]);
    } else if (m.type === 'points') {
      const vis = baker.bakePoints(m.points, m.sun, m.sunHalf, m.minWL || 0.5);
      self.postMessage({ type: 'points', id: m.id, vis }, [vis.buffer]);
    }
  } catch (e) {
    self.postMessage({ type: 'error', id: m.id, message: String(e?.stack || e) });
  }
};
