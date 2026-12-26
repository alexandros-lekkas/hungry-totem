/**
 * How people and killers take light. One material for all of it: soft light that creeps round skin and turns warm where it
 * ends, matt cloth with a pale fuzz at its edges, broad highlights on leather and metal, and shade kept in every point
 * (see stuff.ts) for under chins, sleeves and hems.
 */
import * as THREE from 'three';
import { LIFT } from './lift';
import { PLAIN } from './surface';

/**
 * With smoothed edges a pixel may be worked out just outside its triangle, and beside a thin one the colour there is stretched
 * to anything at all. `centroid` stays inside, and what a part is made of (`vKind`) is never blended.
 */
const INSIDE = {
  vertex: THREE.ShaderChunk.color_pars_vertex.replace(/varying/g, 'centroid varying'),
  fragment: THREE.ShaderChunk.color_pars_fragment.replace(/varying/g, 'centroid varying'),
};

const LIGHT = `
  // Filled in before any light is added up.
  vec3 creep = vec3(0.0);
  float fuzz = 0.0;
  float open = 1.0;
  float gleam = 1.0;
  float tame = 0.0;
  float shy = 0.3;
  // Slow waves folded into each other: blotches and creases without a picture.
  float waves(vec3 p) { p += 1.7 * sin(p.yzx * 0.61 + vec3(0.0, 2.1, 4.3)); vec3 q = sin(p); return (q.x * q.y + q.y * q.z + q.z * q.x) * 0.5; }
  void RE_Direct_Person(const in IncidentLight directLight, const in vec3 geometryPosition, const in vec3 geometryNormal, const in vec3 geometryViewDir, const in vec3 geometryClearcoatNormal, const in PhysicalMaterial material, inout ReflectedLight reflectedLight) {
    float facing = dot(geometryNormal, directLight.direction);
    vec3 bent = saturate((facing + creep) / (1.0 + creep));
    vec3 light = directLight.color * (shy + (1.0 - shy) * open);
    #ifdef LAMPS
      // Eyes get used to lamplight: it stays warm, but everybody keeps their own colour.
      if (wrap > 0.0) light = mix(light, vec3(1.14, 0.99, 0.73) * dot(light, vec3(0.3, 0.55, 0.15)), tame) * 0.58;
    #endif
    // A flame behind somebody draws a warm line round them.
    #ifdef LAMPS
      if (wrap > 0.0) {
        float turned = 1.0 - saturate(dot(geometryNormal, geometryViewDir));
        reflectedLight.directSpecular += directLight.color * turned * turned * saturate(facing + 0.35) * saturate(0.25 - dot(directLight.direction, geometryViewDir)) * open * (0.05 + 0.3 * material.diffuseContribution);
      }
    #endif
    reflectedLight.directDiffuse += light * bent * BRDF_Lambert(material.diffuseContribution);
    if (facing > 0.0) reflectedLight.directSpecular += light * open * facing * gleam * min(BRDF_GGX(directLight.direction, geometryViewDir, geometryNormal, material), vec3(4.0));
    #ifndef PLAIN
      reflectedLight.directSpecular += light * bent * fuzz * (0.05 + 0.5 * material.diffuseContribution) * RECIPROCAL_PI;
    #endif
  }
  #undef RE_Direct
  #define RE_Direct RE_Direct_Person`;

/** The killer's own back is no wall between him and whoever runs before him: a round hole in it, where they are in the picture
 *  (x and y over depth), how wide, and how clear. 0 for everybody else. */
export const HOLE = { value: new THREE.Vector4() };
/** How thin his own weapon is as he lifts it before his own eyes, 0 to 1. */
export const VEIL = { value: 0 };

/** `worn` is for killers: dull skin, and dirt and scuffs on all they wear. `holed`: HOLE goes through it. */
export function skinned(material: THREE.MeshStandardMaterial, worn = false, holed = worn): THREE.MeshStandardMaterial {
  material.defines = { ...material.defines, ...(PLAIN && { PLAIN: '' }), WORN: worn ? '1.0' : '0.0' };
  // Where the hands are at rest and how green they are (weight.ts).
  material.userData.wet = { value: new THREE.Vector4(0, 0, 0, 0) };
  material.userData.worn = worn;
  // How much of a killer is left in the dark (gleam.ts). Always blended, so that no shader is built when he begins to go; person.ts draws him after everything solid.
  material.userData.sunk = { value: 1 };
  if (holed) material.blending = THREE.CustomBlending;
  material.onBeforeCompile = (s) => {
    s.uniforms.wet = material.userData.wet;
    s.uniforms.sunk = material.userData.sunk;
    LIFT.skin?.(s);
    // In the game shade.ts tells lamps from the moon.
    const lamps = THREE.ShaderChunk.lights_pars_begin.includes('float wrap') ? '#define LAMPS' : '';
    s.uniforms.hole = HOLE;
    s.uniforms.veil = VEIL;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nflat varying float vKind;')
      .replace('#include <color_pars_vertex>', INSIDE.vertex)
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;\nvKind = floor(color.a * 0.5 + 0.02);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vRest;\nuniform vec4 wet;\nflat varying float vKind;')
      .replace('#include <color_pars_fragment>', INSIDE.fragment)
      .replace('#include <lights_physical_pars_fragment>', `#include <lights_physical_pars_fragment>\n${lamps}\nuniform vec4 hole;\nuniform float veil;\nuniform float sunk;${LIGHT}`)
      .replace('#include <color_fragment>', `
        ${holed && !worn ? 'if (veil > 0.0 && fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < veil) discard;' : ''}
        ${holed ? `if (hole.w > 0.0) {
          float open = hole.w * smoothstep(1.0, 0.55, length((vViewPosition.xy / vViewPosition.z - hole.xy) * vec2(1.0, 0.72)) / hole.z);
          if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(0.06711056, 0.00583715)))) < open) discard;
        }` : ''}
        float kind = vKind;
        vec3 paint = saturate(vColor.rgb);
        bool flesh = kind == 1.0, cloth = kind == 2.0, hide = kind == 3.0, metal = kind == 4.0, glow = kind == 5.0, hair = kind == 6.0, gloss = kind == 7.0;
        if (kind > 0.5 && !glow) {
          diffuseColor.rgb *= paint * paint;
          open = saturate((vColor.a * 0.5 - kind) / 0.9375);
        } else diffuseColor.rgb *= paint;
        creep = flesh ? vec3(0.4, 0.22, 0.16) : cloth || hair ? vec3(0.16) : vec3(0.1);
        creep *= 1.0 - 0.5 * WORN;
        tame = flesh ? 0.52 : 0.25;
        gleam = flesh ? 1.15 - 0.45 * WORN : hide ? 1.6 : cloth ? 0.6 : 1.0;
        // Where skin meets skin the light that gets out has been through it, and is red.
        // Simple bodies have few points, so shade there runs far over the skin: only a little of it.
        #ifdef PLAIN
          if (flesh) open = 0.6 + 0.4 * open;
        #else
          if (flesh) diffuseColor.rgb *= mix(vec3(1.08, 0.7, 0.52), vec3(1.0), smoothstep(0.1, 0.85, open));
        #endif
        // Wet and green, running up the wrist in drips.
        float slime = wet.w > 0.0 && !glow ? wet.w * smoothstep(0.17, 0.1, distance(vec3(abs(vRest.x), vRest.yz), wet.xyz) + 0.03 * sin(vRest.z * 90.0 + vRest.x * 40.0)) : 0.0;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.05, 0.42, 0.09), 0.85 * slime);
        gleam += 2.0 * slime;
        shy = (flesh ? 0.3 : 0.12) * (1.0 - 0.6 * WORN);
        float dirt = 0.0;
        #ifndef PLAIN
          if (cloth || hide) {
            dirt = waves(vRest * 11.0) * 0.8;
            diffuseColor.rgb *= 1.0 + dirt * (hide ? 0.12 + 0.1 * WORN : 0.02 + 0.17 * WORN);
            // Mud climbs from the hem, and nothing they wear has kept its colour.
            float mud = WORN * smoothstep(1.15, 0.1, vRest.y + 0.35 * dirt) * 0.15;
            diffuseColor.rgb = mix(diffuseColor.rgb, vec3(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11))) * vec3(1.08, 0.98, 0.84), 0.1 * WORN) * (1.0 - mud);
            // Grime settles where little light gets in, and what sticks out is rubbed pale.
            diffuseColor.rgb *= mix(vec3(1.0), mix(vec3(0.42, 0.36, 0.3), vec3(1.34), smoothstep(0.35, 1.0, open + 0.14 * dirt)), WORN);
          }
          // At night what he wears leans to mauve, and never shines pale beside a lantern.
          if (cloth || hide) diffuseColor.rgb *= mix(vec3(1.0), vec3(0.74, 0.6, 0.72), WORN);
          if (cloth) {
            // Threads, only while they are wide enough to see.
            vec3 thread = vRest * 1500.0;
            float seen = 1.0 - smoothstep(1.2, 3.2, length(fwidth(thread)));
            if (seen > 0.0) diffuseColor.rgb *= 1.0 + 0.13 * seen * (sin(thread.x + thread.z) * sin(thread.y));
          }
        #endif`)
      .replace('#include <roughnessmap_fragment>', `
        float roughnessFactor = flesh ? 0.5 + 0.12 * WORN : cloth ? 0.95 : hide ? 0.48 - 0.2 * dirt : metal ? 0.42 : hair ? 0.62 : gloss ? 0.24 : 0.85;
        roughnessFactor = mix(roughnessFactor, 0.18, slime);`)
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metal ? 0.55 : 0.0;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        #ifndef PLAIN
          // The height is the same everywhere and only its strength differs, or it would jump where two parts meet.
          float bump = waves(vRest * vec3(19.0, 31.0, 19.0)) + WORN * waves(vRest * vec3(30.0, 44.0, 30.0));
          vec2 slope = clamp(vec2(dFdx(bump), dFdy(bump)), -0.5, 0.5) * (cloth ? 0.004 : hide ? 0.003 : 0.0);
          vec3 sx = dFdx(vViewPosition), sy = dFdy(vViewPosition);
          vec3 r1 = cross(sy, normal), r2 = cross(normal, sx);
          float det = dot(sx, r1);
          vec3 bent = abs(det) * normal + sign(det) * (slope.x * r1 + slope.y * r2);
          if ((cloth || hide) && dot(bent, bent) > 1e-20) normal = normalize(bent);
        #endif`)
      .replace('#include <lights_physical_fragment>', `
        float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
        // Round limbs: the sides that turn away are deeper, and on skin redder, whatever light there is. The pale rim comes on top.
        float aside = smoothstep(0.2, 0.95, edge) * (1.0 - WORN);
        diffuseColor.rgb *= mix(vec3(1.0), flesh ? vec3(0.72, 0.55, 0.46) : cloth || hair ? vec3(0.68, 0.66, 0.66) : vec3(1.0), aside);
        #include <lights_physical_fragment>
        fuzz = cloth || hair ? edge * edge * edge : flesh ? 1.2 * edge * edge * edge : 0.0;`)
      .replace('#include <aomap_fragment>', `
        // In a fold of skin light bounces about and comes out redder.
        vec3 shut = flesh ? pow(vec3(open), vec3(0.9, 1.35, 1.5)) : vec3(pow(open, 1.9 + 0.7 * WORN) * (1.0 - 0.2 * WORN));
        if (flesh) {
          float under = saturate(-dot(normal, viewMatrix[1].xyz));
          shut *= mix(vec3(1.0), 1.2 * sqrt(diffuseColor.rgb / max(diffuseColor.r, 0.02)), 0.6 + 0.4 * under) * (1.0 + 1.6 * under * (1.0 - 0.7 * WORN));
        }
        reflectedLight.indirectDiffuse *= shut;
        reflectedLight.indirectSpecular *= flesh ? open * (1.35 - 0.6 * WORN) : open;`)
      .replace('#include <opaque_fragment>', `
        vec3 base = max(diffuseColor.rgb, vec3(0.012));
        #ifdef USE_FOG
          // At night: never quite black in the shade, and a cool edge from the mist all round.
          float up = 0.5 + 0.5 * dot(normal, viewMatrix[1].xyz);
          vec3 low = base * (mix(vec3(0.075, 0.06, 0.07), vec3(0.10, 0.15, 0.24), up) + pow(fogColor, vec3(2.2)) * (2.2 - 1.8 * up));
          outgoingLight += low * (0.78 + 1.32 * WORN) * shut + vec3(0.1, 0.15, 0.25) * (1.95 + 1.05 * WORN) * edge * edge * edge * (0.25 + 0.75 * base) * up * open;
        #endif
        // Never burnt out next to a lantern.
        float lum = dot(outgoingLight, vec3(0.3, 0.55, 0.15)) / dot(base, vec3(0.3, 0.55, 0.15));
        outgoingLight *= lum > 0.45 ? (0.45 + (lum - 0.45) / (1.0 + (lum - 0.45) * 0.8)) / lum : 1.0;
        outgoingLight += vec3(0.02, 0.16, 0.035) * slime;
        if (glow) outgoingLight = paint * 1.7;${LIFT.folk ?? ''}
        // One pixel that is not a number, or far too bright, would become a white blot in the glow pass.
        vec3 sane = min(outgoingLight, vec3(8.0));
        if ((floatBitsToUint(sane.x + sane.y + sane.z) & 0x7fffffffu) >= 0x7f800000u) sane = base * 0.2;
        outgoingLight = max(sane, vec3(0.0));
        #include <opaque_fragment>
        ${holed ? 'gl_FragColor = vec4(gl_FragColor.rgb, sunk);' : ''}`);
  };
  material.customProgramCacheKey = () => `person20v${worn}${holed}`;
  return material;
}

/** The same skin for one person alone. It shares picture and shader, so nothing is built anew. */
export const ownSkin = (material: THREE.MeshStandardMaterial): THREE.MeshStandardMaterial => skinned(material.clone(), material.userData.worn as boolean);
