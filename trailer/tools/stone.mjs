/** The head as grey, dull stone: no loose crack over its eye, wet only in the cracks and at the water line, lit green by its own eyes, and no engine smoke before its mouth. */
import { wear } from './head.mjs';
export const grey = (shot, { green = 5, reach = 6, smoke = false, leaf = 0 } = {}) => { const worn = wear(shot); return { ...worn, setup: `async () => { const said = await (${worn.setup})(); const view = window.game().view, seen = new Set(), stones = [];
  view.scene.traverse((o) => { const g = o.geometry; if (!o.isSkinnedMesh || !g?.attributes.crack || o.material.customProgramCacheKey?.() !== 'film-totem') return; stones.push(o);
    if (!seen.has(g)) { seen.add(g);
      const p = g.attributes.position, c = g.attributes.crack, off = (i) => c.getX(i) > 0.02 && p.getX(i) > 0.21 && p.getX(i) < 0.32 && p.getY(i) > 0.95 && p.getY(i) < 1.22 && p.getZ(i) > 0.08;
      const old = g.index.array, kept = []; for (let i = 0; i < old.length; i += 3) if (!off(old[i]) && !off(old[i + 1]) && !off(old[i + 2])) kept.push(old[i], old[i + 1], old[i + 2]);
      console.log('curl out', (old.length - kept.length) / 3); g.setIndex(new g.index.constructor(new Uint32Array(kept), 1)); }
    const m = o.material, before = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => { before.call(m, s, r); let f = s.fragmentShader; const swap = (a, b) => { if (!f.includes(a)) throw new Error('stone: not found: ' + a); f = f.replace(a, () => b); };
      swap('#include <lights_physical_fragment>', \`{ float rock = (1.0 - green) * step(vOwn.x, 0.985), wet = max(smoothstep(0.02, 0.3, vCrack), max(smoothstep(0.34, 0.12, vRest.y + 0.08 * fnoise(vRest * 9.0)), 0.25 * stream));
          diffuseColor.rgb = mix(diffuseColor.rgb, dot(diffuseColor.rgb, vec3(0.3, 0.55, 0.15)) * vec3(0.9, 1.0, 1.06) * 1.25, 0.88 * rock);
          diffuseColor.rgb *= 1.0 + ${leaf.toFixed(2)} * green;
          roughnessFactor = mix(roughnessFactor, mix(0.9, 0.3, wet), step(vOwn.x, 0.985)); soak *= 0.12 + 0.88 * wet; }
        #include <lights_physical_fragment>\`);
      swap('outgoingLight += ownLight * vOwn.y', \`outgoingLight = mix(outgoingLight, dot(outgoingLight, vec3(0.3, 0.55, 0.15)) * vec3(0.82, 1.02, 1.0), 0.7 * (1.0 - green) * step(vOwn.x, 0.985));
        outgoingLight += ownLight * vOwn.y\`);
      s.fragmentShader = f; };
    m.customProgramCacheKey = () => 'film-totem-grey'; m.needsUpdate = true; });
  if (!stones.length) console.log('stone: no totem here');
  const before = view.finale.lamps.bind(view.finale), C = view.moon.color.constructor, tint = new C('#5cff95');
  view.finale.lamps = (...x) => [...before(...x), ...stones.filter((o) => { for (let p = o; p; p = p.parent) if (!p.visible) return false; return true; }).slice(0, 1).map((o) => { const e = o.matrixWorld.elements, at = (x, y, z) => [0, 1, 2].map((k) => e[k] * x + e[4 + k] * y + e[8 + k] * z + e[12 + k]), [px, py, pz] = at(0, 1.2, 0.95); return { x: px, y: py, z: pz, power: ${green}, color: tint, reach: ${reach} }; })];
  ${smoke ? '' : `const D = view.effects.dots, sp = D.spawn.bind(D); D.spawn = (l, ...r) => { if (l.grow === 4.2 && l.gravity === -0.7) return; sp(l, ...r); };`}
  return said; }` }; };
