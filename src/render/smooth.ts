/**
 * The smooth edges of low, where the browser cannot be trusted with them. On an NVIDIA card through OpenGL (Chrome on Linux) the clearing
 * of a smoothed screen now and then lands after the first things are drawn: they lose their colour but go on hiding what is behind them,
 * so for one picture the walls round you were black. Cleared to pink they were pink. A plain screen never did it, so there the picture is
 * smoothed in a buffer of its own and copied over. Everybody else keeps the browser's own way.
 */
import * as THREE from 'three';
import { PHONE, PLAIN } from './quality';

export const wipes = (card: string): boolean => /nvidia.*opengl/i.test(card);

/** The card's name, asked before the screen is made, as that cannot be changed afterwards. Only where it can matter. */
function card(): string {
  if (typeof document === 'undefined' || !PLAIN || PHONE || !/linux/i.test(navigator.userAgent)) return '';
  const gl = document.createElement('canvas').getContext('webgl2', { antialias: false, depth: false, powerPreference: 'high-performance' });
  if (!gl) return '';
  const name = String(gl.getParameter(gl.getExtension('WEBGL_debug_renderer_info')?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER));
  gl.getExtension('WEBGL_lose_context')?.loseContext();
  return name;
}
const OWN = wipes(card());
/** Whether the browser is to smooth the screen. */
export const SMOOTHED = PLAIN && !OWN;

let buffer: THREE.WebGLRenderTarget | undefined;
/** Draws a whole picture onto the screen, where post.ts has no part in it. A page that was loaded for post.ts has no smoothed screen either. */
export function onScreen(renderer: THREE.WebGLRenderer, draw: () => void, own = !SMOOTHED): void {
  if (!own) return draw();
  if (!buffer) {
    // The format is named, or three.js smooths in one and copies into another, which leaves it black.
    buffer = new THREE.WebGLRenderTarget(4, 4, { samples: 4, colorSpace: THREE.SRGBColorSpace, internalFormat: 'RGBA8', resolveDepthBuffer: false });
    // Drawn into as if it were the screen: the same shaders, so that none has to be made in the middle of a match.
    (buffer as THREE.WebGLRenderTarget & { isXRRenderTarget: boolean }).isXRRenderTarget = true;
  }
  const { width, height } = renderer.domElement;
  buffer.setSize(width, height);
  renderer.setRenderTarget(buffer);
  draw();
  renderer.setRenderTarget(null);
  const { state } = renderer;
  const gl = renderer.getContext() as WebGL2RenderingContext;
  state.bindFramebuffer(gl.READ_FRAMEBUFFER, (renderer.properties.get(buffer) as { __webglFramebuffer: WebGLFramebuffer }).__webglFramebuffer);
  state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, null);
  gl.blitFramebuffer(0, 0, width, height, 0, 0, width, height, gl.COLOR_BUFFER_BIT, gl.NEAREST);
  state.bindFramebuffer(gl.READ_FRAMEBUFFER, null);
}
