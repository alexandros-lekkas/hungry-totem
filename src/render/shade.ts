/** How light falls on everything: lamps with a soft core, soft shadows of people, and a cool edge from the moon. Changes the shaders built into Three.js. */
import * as THREE from 'three';
import { PLAIN } from './surface';

/** The nearest people, as seen from the camera: where their feet are and how tall they are. Zero height means nobody. */
export const FOLK = 5;
export const folk = new Float32Array(FOLK * 4);
/** Lamps whose light people block. */
const BLOCKED = PLAIN ? 1 : 3;
// Every lit material shares this one list.
Object.assign(THREE.ShaderLib.physical.uniforms, { folk: { value: folk } });

const swap = (chunk: keyof typeof THREE.ShaderChunk, from: string, to: string) => {
  if (!THREE.ShaderChunk[chunk].includes(from)) throw new Error(`Three.js changed ${chunk}`);
  THREE.ShaderChunk[chunk] = THREE.ShaderChunk[chunk].replace(from, to);
};

// The moon's shadows are drawn in a square round you. They fade out towards its border instead of ending in a line.
THREE.ShaderChunk.shadowmap_pars_fragment = THREE.ShaderChunk.shadowmap_pars_fragment.replaceAll('return mix( 1.0, shadow, shadowIntensity );',
  'return mix( 1.0, shadow, shadowIntensity * smoothstep( -0.5, -0.38, -max( abs( shadowCoord.x - 0.5 ), abs( shadowCoord.y - 0.5 ) ) ) );');

// A lamp is a ball of light, not a point, so nothing close to it burns out. The campfire, which reaches 9 m, is the widest.
swap('lights_pars_begin', '1.0 / max( pow( lightDistance, decayExponent ), 0.01 )', '1.0 / ( ( abs( cutoffDistance - 9.0 ) < 0.5 ? 2.0 : 1.4 ) + pow( lightDistance, decayExponent ) )');
swap('lights_pars_begin', 'uniform vec3 ambientLightColor;', `uniform vec3 ambientLightColor;
  // Light from a lamp creeps a little way round things.
  float wrap = 0.0;
  #ifdef STANDARD
    uniform vec4 folk[${FOLK}];
    float grim = 0.0;
    // How much of a lamp's light gets past the people around it.
    float past(vec3 p, vec3 lamp) {
      float open = 1.0;
      vec3 up = viewMatrix[1].xyz;
      vec3 way = lamp - p;
      float rise = dot(way, up);
      way -= up * rise;
      float wide = max(dot(way, way), 1e-4);
      float reach = sqrt(wide);
      for (int k = 0; k < ${FOLK}; k++) {
        float tall = folk[k].w;
        if (tall < 0.1) continue;
        vec3 a = p - folk[k].xyz;
        float h = dot(a, up);
        a -= up * h;
        float r = tall * 0.17;
        float t = clamp(-dot(a, way) / wide, 0.0, 1.0);
        h += rise * t;
        // The killer takes less lamplight than anything else near him, and shows by his edge.
        if (tall > 2.0) {
          float him = smoothstep(r * 3.2, r * 2.2, length(a)) * smoothstep(0.06, 0.3, h) * smoothstep(tall + 0.5, tall + 0.2, h);
          open *= 1.0 - 0.4 * him;
          grim = max(grim, him);
        }
        // Most people are nowhere near this ray, and the rest of the sums would come to nothing.
        float soft = r * 0.5 + 0.4 * t * reach;
        vec3 off = a + way * t;
        float miss = dot(off, off);
        if (miss >= (r + soft) * (r + soft) || h >= tall + 0.15 || h <= -0.4) continue;
        miss = sqrt(miss);
        float hit = smoothstep(r + soft, max(r - soft, 0.0), miss) * smoothstep(tall + 0.15, tall - 0.25, h) * smoothstep(-0.4, 0.05, h);
        // Nobody shades themselves here: the way they are shaped does that.
        hit *= smoothstep(r * 1.5, r * 2.1, length(a)) * smoothstep(r * 0.9, r * 1.4, length(a + way));
        open *= 1.0 - 0.82 * hit;
      }
      return open;
    }
    // The dark patch under everyone's feet.
    float footing(vec3 p, float level) {
      float open = 1.0;
      vec3 up = viewMatrix[1].xyz;
      for (int k = 0; k < ${FOLK}; k++) {
        float tall = folk[k].w;
        if (tall < 0.1) continue;
        vec3 a = p - folk[k].xyz;
        float h = dot(a, up);
        a -= up * h;
        float r = tall * 0.22;
        if (dot(a, a) > 7.0 * r * r || abs(h) > 0.35) continue;
        open *= 1.0 - 0.45 * exp(-dot(a, a) / (r * r)) * smoothstep(0.35, 0.0, abs(h)) * level;
      }
      return open;
    }
  #endif`);
swap('lights_physical_pars_fragment', 'float dotNL = saturate( dot( geometryNormal, directLight.direction ) );', 'float dotNL = saturate( ( dot( geometryNormal, directLight.direction ) + wrap ) / ( 1.0 + wrap ) );');
swap('lights_physical_pars_fragment', 'reflectedLight.directSpecular += irradiance * specularBRDF', 'reflectedLight.directSpecular += saturate( dot( geometryNormal, directLight.direction ) ) * directLight.color * min( specularBRDF, vec3( 4.0 ) )');
swap('lights_fragment_begin', 'getPointLightInfo( pointLight, geometryPosition, directLight );', `getPointLightInfo( pointLight, geometryPosition, directLight );
    #ifdef STANDARD
      wrap = 0.2;
      #if UNROLLED_LOOP_INDEX < ${BLOCKED}
        if (directLight.visible) directLight.color *= past(geometryPosition, pointLight.position);
      #endif
    #endif`);
// Lamps reach 7.5 m. Whatever none of their light gets to need not work it out. The first of these lines is the one for lamps.
swap('lights_fragment_begin', 'RE_Direct( directLight,', 'if (directLight.visible) RE_Direct( directLight,');
swap('lights_fragment_begin', 'getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight );\n wrap = 0.0;');
THREE.ShaderChunk.lights_fragment_end = `
  #if defined(STANDARD) && defined(RE_IndirectDiffuse)
  {
    float level = max(dot(geometryNormal, viewMatrix[1].xyz), 0.0);
    float feet = footing(geometryPosition, level);
    irradiance *= feet;
    reflectedLight.directDiffuse *= 0.35 + 0.65 * feet;
    // What stands right before your eyes always has a tone, brightest where it faces you, also with no lamp near.
    reflectedLight.indirectDiffuse += diffuseColor.rgb * vec3(0.2, 0.23, 0.3) * saturate(dot(geometryNormal, geometryViewDir)) * exp(-0.5 * dot(geometryPosition, geometryPosition));
    #if NUM_DIR_LIGHTS > 0
      // The moon catches the edge of things, most of all when they stand in front of it.
      vec3 moonWay = directionalLights[0].direction;
      float turned = pow(1.0 - saturate(dot(geometryNormal, geometryViewDir)), 3.0);
      float lit = saturate(dot(geometryNormal, moonWay) * 0.7 + 0.45) * (0.4 + 0.6 * saturate(0.3 - dot(geometryViewDir, moonWay)));
      reflectedLight.directSpecular += directionalLights[0].color * turned * lit * (0.12 + 0.6 * grim + 0.8 * diffuseColor.rgb) * (1.0 - 0.9 * level);
    #endif
  }
  #endif
` + THREE.ShaderChunk.lights_fragment_end;

// Weak machines: the same light with fewer sums. Highlights keep their shape with one square root instead of five, light from
// all round loses the same small part everywhere, and the moon's shadow is looked at once a pixel, which the card blends out of four.
if (PLAIN) {
  const cut = (chunk: keyof typeof THREE.ShaderChunk, from: RegExp, to: string) => {
    if (!from.test(THREE.ShaderChunk[chunk])) throw new Error(`Three.js changed ${chunk}`);
    THREE.ShaderChunk[chunk] = THREE.ShaderChunk[chunk].replace(from, (all, head) => (typeof head === 'string' ? head : '') + to.replace('$&', () => all));
  };
  cut('lights_physical_pars_fragment', /vec3 specularBRDF = BRDF_GGX\( directLight[\s\S]*?reflectedLight\.directDiffuse \+= irradiance \* diffuseBRDF \* \( 1\.0 - F \);/, `
    float toEye = dot(geometryNormal, geometryViewDir), toLight = dot(geometryNormal, directLight.direction);
    float alike = 2.0 + 2.0 * dot(geometryViewDir, directLight.direction);
    float a = pow2(max(material.roughness, 0.045));
    float lobe = min(pow2(max(toLight + toEye, 0.0)) / max(alike, 1e-4), 1.0) * (a * a - 1.0) + 1.0;
    float graze = 1.0 - 0.5 * sqrt(max(alike, 0.0));
    toEye = saturate(toEye);
    toLight = saturate(toLight);
    vec3 shows = mix(material.specularColorBlended, vec3(material.specularF90), pow4(graze) * graze);
    reflectedLight.directSpecular += toLight * directLight.color * min(shows * (0.5 * RECIPROCAL_PI * a * a / (lobe * lobe * max(mix(2.0 * toLight * toEye, toLight + toEye, a), 1e-4))), vec3(4.0));
    reflectedLight.directDiffuse += irradiance * RECIPROCAL_PI * (1.0 - shows) * material.diffuseContribution;`);
  cut('lights_fragment_begin', /#ifdef STANDARD\s+float dotNVms[\s\S]*?#endif\s*#endif/, '');
  // Light from all round: a small part is mirrored, more where a surface turns away and where it is smooth. In numbers fitted to the long sums (off by 0.03 at most).
  cut('lights_fragment_end', /RE_IndirectDiffuse\([^;]*;/, `#ifdef STANDARD
      float smoothness = 1.0 - material.roughness;
      vec3 mirrored = min(0.04, 0.013 + 0.053 * smoothness) + (0.06 + 0.6 * smoothness * smoothness) * pow4(1.0 - saturate(dot(geometryNormal, geometryViewDir))) + 0.85 * (material.specularColorBlended - 0.04);
      irradiance *= RECIPROCAL_PI;
      reflectedLight.indirectDiffuse += irradiance * (1.0 - mirrored) * material.diffuseContribution;
      reflectedLight.indirectSpecular += irradiance * mirrored;
    #else
      $&
    #endif`);
  THREE.ShaderChunk.lights_fragment_end = THREE.ShaderChunk.lights_fragment_end.replace('#if defined( RE_IndirectSpecular )', '#if defined( RE_IndirectSpecular ) && !defined( STANDARD )');
  cut('lights_fragment_begin', /vec3 radianceNormal = geometryNormal;/, '');
  cut('lights_fragment_begin', /vec3 radiance = getIndirectLightRadiance\([^;]*;/, 'vec3 radiance = vec3( 0.0 );');
  cut('shadowmap_pars_fragment', /vec2 texelSize = vec2\( 1\.0 \) \/ shadowMapSize;\s*vec2 radius[\s\S]*?\) \* 0\.2;/, 'shadow = texture( shadowMap, shadowCoord.xyz );');
}

/**
 * Night grade, used straight in materials on phones and in the last pass elsewhere. Squeezes bright light
 * without changing its hue, so a face beside a lantern stays a face.
 */
export const GRADE = `
  vec3 grade(vec3 c) {
    float m = max(max(c.r, c.g), max(c.b, 1e-5));
    // At 0.42 the shoulder meets the straight line with the same slope. Keep colour in hot lamps.
    float to = m < 0.42 ? m : 1.0 - (0.58 * 0.58) / (m + 0.16);
    c *= to / m;
    c = mix(c, vec3(to), 0.55 * (1.0 - 1.0 / (0.35 * max(m - 0.9, 0.0) + 1.0)));
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    // Keep detail below the trees. The curve still goes through black and meets the old grade at l = 0.09.
    c *= (l + 0.015) / (l + 0.063);
    return clamp(mix(vec3(l), c, 0.96), 0.0, 1.0);
  }`;
swap('tonemapping_pars_fragment', 'vec3 CustomToneMapping( vec3 color ) { return color; }', `${GRADE}\nvec3 CustomToneMapping( vec3 color ) { return grade( color * toneMappingExposure ); }`);
