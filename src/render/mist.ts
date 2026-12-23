/** Fog for everything: thicker near the ground, uneven, and lit up towards the moon. Replaces the fog built into Three.js. */
import * as THREE from 'three';

export const MOON_WAY = new THREE.Vector3(-0.5, 0.42, -0.76).normalize();
const { x, y, z } = MOON_WAY;
/** The colour of mist in a direction, from its plain colour. The sky ends in the same colour, so they meet without an edge. */
export const MIST = `
  vec3 mistOf(vec3 mist, vec3 way) {
    float near = max(dot(way, vec3(${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)})), 0.0);
    // Palest just over the ground, darker above.
    float red = smoothstep(0.7, 1.15, mist.r / max(mist.b, 1e-4));
    // Away from the moon it is only a little lighter than what stands in it.
    float side = 0.66 + 0.34 * smoothstep(-0.55, 0.75, dot(way, vec3(${x.toFixed(4)}, ${y.toFixed(4)}, ${z.toFixed(4)})));
    #ifdef TONE_MAPPING
      // Phones have no glowing air in front of things, so what lies over the ground far off is paler instead, in the sky as well.
      mist *= 1.0 + 1.1 * exp(-abs(way.y) * 8.0);
    #endif
    return mist * (side * (mix(1.0, 0.4, smoothstep(0.0, 0.32, way.y)) + 0.3 * exp(-abs(way.y) * 22.0)) + mix(vec3(0.22), vec3(1.7, 0.5, 0.4), red) * pow(near, 5.0));
  }`;

Object.assign(THREE.ShaderChunk, {
  fog_pars_vertex: `#ifdef USE_FOG
    varying vec3 vFogWay;
  #endif`,
  fog_vertex: `#ifdef USE_FOG
    vFogWay = mvPosition.xyz * mat3(viewMatrix);
  #endif`,
  fog_pars_fragment: `#ifdef USE_FOG
    uniform vec3 fogColor;
    uniform float fogDensity;
    varying vec3 vFogWay;
    float drift(vec2 p) { return sin(p.x * 0.11 + sin(p.y * 0.07) * 2.0) * sin(p.y * 0.13 + sin(p.x * 0.05 + 2.0) * 2.0); }
    ${MIST}
  #endif`,
  fog_fragment: `#ifdef USE_FOG
    {
    float span = max(length(vFogWay), 0.01);
    vec3 way = vFogWay / span;
    // Thin close by, then each line of trees paler than the one before it.
    // Nothing close by is veiled, so it keeps its darks.
    float clear = span * span * span / (span * span + 324.0);
    // Higher up the air is clear.
    float mid = max(cameraPosition.y + vFogWay.y * 0.5, 0.0);
    float thick = fogDensity;
    #ifdef TONE_MAPPING
      // Phones have no drifting mist in front of things, so the plain mist does its part.
      thick *= 1.7;
    #endif
    float haze = exp(-thick * (0.2 + 0.5 * exp(-mid / 9.0)) * clear);
    // Mist lies low and gathers in hollows.
    float rise = abs(vFogWay.y) < 0.05 ? 0.05 : vFogWay.y;
    float low = (exp(-max(cameraPosition.y, 0.0) / 4.0) - exp(-max(cameraPosition.y + rise, 0.0) / 4.0)) * 4.0 / rise * clear;
    vec2 there = cameraPosition.xz + vFogWay.xz;
    // From a hill you look down on it lying in the valleys, with the crowns standing out.
    float hill = clamp(cameraPosition.y - 6.0, 0.0, 10.0);
    #ifndef TONE_MAPPING
      haze *= exp(-low * thick * (0.9 + 0.35 * hill) * max(1.1 + (1.2 + 0.05 * hill) * drift(there) + (0.5 + 0.03 * hill) * drift(there * 3.1 + 5.0), 0.05));
    #else
      haze *= exp(-low * thick * (0.9 + 0.35 * hill) * max(1.1 + (1.2 + 0.05 * hill) * drift(there), 0.05));
      // Two banks for phones, as sheets that stand about 13 and 26 m away: whatever is behind one is seen through it.
      vec2 behind = smoothstep(vec2(9.0, 22.0), vec2(16.0, 34.0), vec2(span));
      if (behind.x > 0.0) {
        vec2 high = cameraPosition.y - 1.4 + way.y * vec2(13.0, 26.0);
        vec2 bank = vec2(drift((cameraPosition.xz + way.xz * 13.0) * 1.7), drift((cameraPosition.xz + way.xz * 26.0) * 1.3 + 40.0));
        bank = smoothstep(vec2(-0.3), vec2(0.6), bank) * exp(-max(high, 0.0) / vec2(1.7, 3.2));
        haze *= exp(-dot(bank * behind, vec2(0.9, 1.3)));
      }
    #endif
    #ifdef TONE_MAPPING
      // Straight to the screen: Three.js hands this colour over ready for it, so undo that first.
      vec3 mist = toneMapping(mistOf(pow(fogColor, vec3(2.2)), way));
    #else
      vec3 mist = mistOf(fogColor, way);
    #endif
    gl_FragColor.rgb = mix(linearToOutputTexel(vec4(mist, 1.0)).rgb, gl_FragColor.rgb, haze);
    }
  #endif`,
});
