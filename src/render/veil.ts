/**
 * Leaves of a crown the camera has got into: what hangs right before your eyes is lifted out of the middle of the picture.
 * Only by where a leaf is seen, so it glides as you walk and never jumps. Low plants make way in surface.ts and by `bowed`.
 */
/** How far to lift a point that is seen `side` metres to the right, `up` above and `deep` before the middle of the lens. Plain sums, so a test can run it as it stands. */
export const VEIL_GLSL = `
  float lifted(float side, float up, float deep) {
    float near = (1.0 - smoothstep(1.9, 2.9, deep)) * smoothstep(-1.6, -0.6, deep) * (1.0 - smoothstep(1.1, 2.1, abs(side)));
    return near * max(0.0, 0.2 + 0.32 * max(deep, 0.0) - up);
  }`;
/** In the shader, once `root` and `transformed` are known. Nothing below 1.7 metres: the tallest bush has 1.6, so it hides as well as ever. */
export const VEIL_LIFT = `
  float high = position.y * length(instanceMatrix[1].xyz);
  if (high > 1.7 && dot(root.xz - cameraPosition.xz, root.xz - cameraPosition.xz) < 100.0) {
    mat3 m = mat3(modelMatrix) * mat3(instanceMatrix);
    vec3 seenAt = mat3(viewMatrix) * (root + m * transformed - cameraPosition);
    float lift = smoothstep(1.7, 2.3, high) * lifted(seenAt.x, seenAt.y, -seenAt.z);
    if (lift > 0.0) transformed += transpose(m) * vec3(viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1]) * lift / vec3(dot(m[0], m[0]), dot(m[1], m[1]), dot(m[2], m[2]));
  }`;
/** How high the tallest of the low plants still stands this far from the eye: it lies down before its long leaves are in your face, all of it by the same measure. */
export const bowed = (off: number): number => {
  const t = Math.min(1, Math.max(0, (off - 1.5) / 1.6));
  return 0.3 + 0.7 * t * t * (3 - 2 * t);
};
