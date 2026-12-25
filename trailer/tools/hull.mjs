/** The boat without the net that hangs down the outside of its hull: every strand is a small piece of its own, all on one side, below the rim. */
export const NET = `{ const V7 = window.game().view, done7 = new Set();
  const strip = (o) => { const g = o.geometry; if (!o.isMesh || !g.index || done7.has(g)) return; done7.add(g);
    const P = g.attributes.position, I = g.index.array, near = new Map(), up = [], root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }, id = new Int32Array(P.count);
    for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map((v) => Math.round(v * 2000)).join(); if (!near.has(k)) { near.set(k, up.length); up.push(up.length); } id[i] = near.get(k); }
    for (let i = 0; i < I.length; i += 3) { const a = root(id[I[i]]); up[root(id[I[i + 1]])] = a; up[root(id[I[i + 2]])] = root(a); }
    const parts = new Map(); for (let i = 0; i < P.count; i++) { const r = root(id[i]); let b = parts.get(r); if (!b) parts.set(r, b = { n: new Set(), x: [9, -9], y: [9, -9], z: [9, -9] }); b.n.add(id[i]); for (const [k, v] of [['x', P.getX(i)], ['y', P.getY(i)], ['z', P.getZ(i)]]) { b[k][0] = Math.min(b[k][0], v); b[k][1] = Math.max(b[k][1], v); } }
    const gone = new Set([...parts].filter(([, b]) => b.n.size <= 34 && b.x[1] < -0.7).map(([r]) => r)); let many = 0; const index = new I.constructor(I);
    for (let i = 0; i < I.length; i += 3) if (gone.has(root(id[I[i]]))) { index[i + 1] = index[i + 2] = index[i]; many++; }
    const of = [...parts].filter(([r]) => gone.has(r)).map(([, b]) => b), span = (k) => [Math.min(...of.map((b) => b[k][0])), Math.max(...of.map((b) => b[k][1]))].map((v) => +v.toFixed(2));
    console.log('net out', many, 'triangles', gone.size, 'pieces', JSON.stringify([span('x'), span('y'), span('z')]), 'of', I.length / 3); g.setIndex(new g.index.constructor(index, 1)); };
  for (const b of new Set([V7.boat, V7.made?.boat, V7.stage?.boat, ...Object.values(V7).map((v) => v?.boat)])) b?.traverse?.(strip); if (!done7.size) console.log('net: no boat found'); }`;
