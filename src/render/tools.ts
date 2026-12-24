/** What ultra.ts works with. Handed over, because a file the page waits for cannot ask the page's own code for anything, and splitting that up would make everybody's download bigger. */
import {
  Color, CustomBlending, DataTexture, HalfFloatType, Matrix4, OneFactor, PerspectiveCamera, Plane, Quaternion, RGBFormat, ShaderChunk, UnsignedInt101111Type, Vector2, Vector3, Vector4, WebGLRenderTarget,
} from 'three';
import { landHeight } from '../sim/island';
import { LIFT } from './lift';
import { MIST, MOON_WAY } from './mist';
import { Post, pass } from './post';
import { quality } from './quality';

export const tools = {
  THREE: { Color, CustomBlending, DataTexture, HalfFloatType, Matrix4, OneFactor, PerspectiveCamera, Plane, Quaternion, RGBFormat, ShaderChunk, UnsignedInt101111Type, Vector2, Vector3, Vector4, WebGLRenderTarget } as const,
  LIFT, MIST, MOON_WAY, Post, pass, quality, landHeight,
};
export type Tools = typeof tools;
