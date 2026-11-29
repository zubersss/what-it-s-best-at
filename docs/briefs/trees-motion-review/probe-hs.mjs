import { loadWorld } from '../../../scripts/lib/loadWorld.mjs';
const t0 = Date.now();
const { world, hs } = await loadWorld('haven');
console.log('loaded', Date.now() - t0, 'ms; keys', Object.keys(hs).slice(0, 30).join(','));
console.log('scene.start', JSON.stringify(world.scene.start));
