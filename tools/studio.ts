/** The photo studio of the reference pictures, for sheet.ts: one big soft light high on the left, a pale room, and a strip of light behind each shoulder. */
import * as THREE from 'three';

/** Lights are dimmed by this and the picture brightened by it, because bodies squeeze bright light the way the game needs. */
const DIM = 0.36;
const SAMPLES = 40;

export function studio(r: THREE.WebGLRenderer, scene: THREE.Scene): (cam: THREE.Camera) => void {
  const room = new THREE.Scene();
  const wall = new THREE.Mesh(new THREE.SphereGeometry(20, 32, 16), new THREE.ShaderMaterial({
    side: THREE.BackSide, vertexShader: 'varying vec3 w; void main() { w = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec3 w; void main() { vec3 d = normalize(w);
      float v = mix(0.1, 0.62, smoothstep(-0.7, 0.9, d.y));
      v += 5.0 * smoothstep(0.86, 0.97, dot(d, normalize(vec3(-0.35, 0.55, 0.78))));
      v += 6.0 * smoothstep(0.8, 0.95, dot(d, normalize(vec3(-0.95, 0.25, -0.15)))) + 6.0 * smoothstep(0.8, 0.95, dot(d, normalize(vec3(0.95, 0.25, -0.15))));
      gl_FragColor = vec4(v * vec3(0.985, 0.99, 1.0), 1.0); }`,
  }));
  room.add(wall);
  scene.environment = new THREE.PMREMGenerator(r).fromScene(room, 0.02).texture;
  scene.environmentIntensity = 0.48 * DIM;
  r.toneMapping = THREE.NoToneMapping;
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFShadowMap;
  const key = new THREE.DirectionalLight('#fffcf8', 1.38 * DIM);
  key.castShadow = true;
  Object.assign(key.shadow.camera, { left: -7, right: 7, top: 6, bottom: -4 });
  key.shadow.normalBias = 0.02;
  key.shadow.mapSize.set(2048, 2048);
  scene.add(key);
  const back = new THREE.Color('#dad9d8');
  scene.background = back.clone().multiplyScalar(DIM);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ opacity: 0.32 }));
  floor.receiveShadow = true;
  scene.add(floor);

  return (cam) => {
    // Eyes shine a little by themselves at night, not in a photo studio.
    scene.traverse((o) => { if (o instanceof THREE.Mesh && o.material instanceof THREE.MeshStandardMaterial && o.parent?.name === 'eyes') { o.material.emissiveIntensity = 0; o.material.color.set('#e2e2e2'); } });
    // The same picture many times with the light moved about its frame, added up: truly soft shadows.
    const size = r.getDrawingBufferSize(new THREE.Vector2());
    const one = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType, samples: 4 });
    const sum = new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.FloatType });
    const eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const add = new THREE.ShaderMaterial({
      uniforms: { t: { value: one.texture }, k: { value: 1 / SAMPLES } }, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, depthTest: false, transparent: true,
      vertexShader: 'varying vec2 u; void main() { u = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float k; void main() { gl_FragColor = vec4(texture2D(t, u).rgb * k, 1.0); }',
    });
    const show = new THREE.ShaderMaterial({
      uniforms: { t: { value: sum.texture }, k: { value: 1 / DIM } }, depthTest: false, vertexShader: add.vertexShader,
      // Straight up to 0.7, then an easy shoulder, so painted colours come out as chosen.
      fragmentShader: `varying vec2 u; uniform sampler2D t; uniform float k; void main() {
        vec3 c = texture2D(t, u).rgb * k; vec3 o = max(c - 0.7, 0.0); c = min(c, 0.7) + o / (1.0 + o / 0.3);
        gl_FragColor = vec4(c, 1.0);
        #include <colorspace_fragment>
      }`,
    });
    const page = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), add);
    page.frustumCulled = false;
    const flat = new THREE.Scene().add(page);
    r.autoClear = false;
    r.setRenderTarget(sum);
    r.setClearColor(0, 0);
    r.clear();
    for (let i = 0; i < SAMPLES; i++) {
      const [a, d] = [i * 2.39996, Math.sqrt((i + 0.5) / SAMPLES) * 3.4];
      key.position.set(-3.2 + Math.cos(a) * d, 5.4 + Math.sin(a) * d * 0.8, 8.2 - Math.sin(a) * d * 0.5);
      r.setRenderTarget(one);
      r.clear();
      r.render(scene, cam);
      page.material = add;
      r.setRenderTarget(sum);
      r.render(flat, eye);
    }
    page.material = show;
    r.setRenderTarget(null);
    r.clear();
    r.render(flat, eye);
  };
}

/** The light of the game itself, without its mist and glow: `lantern` in their own hand, `fire` 1.5 m to the side, `moon` behind them, or `dark`, the moon in front. */
export async function night(r: THREE.WebGLRenderer, scene: THREE.Scene, kind: string): Promise<(cam: THREE.Camera) => void> {
  await import('../src/render/shade');
  const mist = new THREE.Color('#384664').multiplyScalar(1 / 1.6);
  r.toneMapping = THREE.CustomToneMapping;
  r.toneMappingExposure = 1.6;
  r.shadowMap.enabled = true;
  scene.background = mist;
  scene.fog = new THREE.FogExp2(mist, 0.027);
  scene.add(new THREE.HemisphereLight('#566fa0', '#262430', 0.72));
  const moon = new THREE.DirectionalLight('#a4bbea', 1.25);
  moon.position.set(-5, 4.2, kind === 'dark' ? 7.6 : -7.6);
  moon.castShadow = true;
  Object.assign(moon.shadow.camera, { left: -7, right: 7, top: 6, bottom: -4 });
  moon.shadow.normalBias = 0.05;
  moon.shadow.bias = -0.0005;
  moon.shadow.mapSize.set(2048, 2048);
  scene.add(moon);
  const lamp = new THREE.PointLight('#ffb670', kind === 'fire' ? 15 : kind === 'moon' || kind === 'dark' ? 0 : 5, kind === 'fire' ? 11 : 7.5, 1.7);
  lamp.position.set(kind === 'fire' ? 1.5 : 0.34, kind === 'fire' ? 0.8 : 1.05, kind === 'fire' ? 0.5 : 0.62);
  scene.add(lamp);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#4c3a2c', roughness: 1 }));
  ground.receiveShadow = true;
  scene.add(ground);
  return (cam) => r.render(scene, cam);
}

/** The colour a picture shows on somebody's cheeks, forearms and calves: the middle one of many points of skin found there. For matching the reference. */
export function skinSpots(canvas: HTMLCanvasElement, cam: THREE.Camera, root: THREE.Object3D): Record<string, string> {
  const page = document.createElement('canvas');
  page.width = canvas.width;
  page.height = canvas.height;
  const c = page.getContext('2d', { willReadFrequently: true })!;
  c.drawImage(canvas, 0, 0);
  const body = root.children.find((o) => o instanceof THREE.SkinnedMesh) as THREE.SkinnedMesh;
  const [pos, nor, col] = ['position', 'normal', 'color'].map((n) => body.geometry.getAttribute(n));
  const height = new THREE.Box3().setFromBufferAttribute(pos as THREE.BufferAttribute).max.y;
  const found: Record<string, number[][]> = { face: [], arm: [], leg: [] };
  const v = new THREE.Vector3();
  const ray = new THREE.Raycaster();
  root.updateMatrixWorld(true);
  for (let i = 0; i < pos.count; i++) {
    if (Math.floor(col.getW(i) / 2 + 0.002) !== 1 || nor.getZ(i) < 0.75) continue;
    const y = pos.getY(i) / height;
    const where = y > 0.64 ? 'face' : Math.abs(pos.getX(i)) > 0.2 && y > 0.3 ? 'arm' : y > 0.08 && y < 0.26 ? 'leg' : '';
    if (!where || found[where].length > 150) continue;
    body.getVertexPosition(i, v).applyMatrix4(body.matrixWorld);
    // Only what the camera really sees.
    const eye = v.clone().project(cam);
    ray.setFromCamera(new THREE.Vector2(eye.x, eye.y), cam);
    const hit = ray.intersectObject(root, true)[0];
    if (!hit || hit.point.distanceTo(v) > 0.004) continue;
    found[where].push([...c.getImageData(Math.round(((eye.x + 1) / 2) * page.width), Math.round(((1 - eye.y) / 2) * page.height), 1, 1).data]);
  }
  const middle = (list: number[][], k: number) => list.map((p) => p[k]).sort((a, b) => a - b)[Math.floor(list.length / 2)] ?? 0;
  return Object.fromEntries(Object.entries(found).map(([n, l]) => [n, `#${[0, 1, 2].map((k) => middle(l, k).toString(16).padStart(2, '0')).join('')}`]));
}
