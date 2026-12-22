/** Runs in the page. Places the camera by hand: `from` and `to` are heights above the ground, not the sea. */
export const helpers = () => {
  const g = window.game();
  const t = {
    g, world: () => g.session.game.world, sim: () => g.session.game,
    place: (name) => window.game().places.find((p) => p.name.toLowerCase().includes(name)),
    /** Look at a spot from a distance and an angle. */
    look(x, z, { away = 8, angle = 0, up = 2, at = 1.2, fov = 50 } = {}) {
      const land = window.game().land;
      const fx = x + Math.sin(angle) * away, fz = z + Math.cos(angle) * away;
      const y = Math.max(0, land(x, z));
      window.game().view.still = { from: [fx, Math.max(y + up, land(fx, fz) + 0.4, 0.7), fz], to: [x, y + at, z], fov };
    },
    put(p, x, z, yaw = 0, more = {}) { Object.assign(p, { x, z, y: Math.max(0, window.game().land(x, z)), yaw, aim: yaw, vx: 0, vy: 0, vz: 0, speed: 0, hiding: -1, grounded: true, ...more }); },
    /** Clear, flat, dry ground near a spot. */
    open(x, z, room = 4) {
      const { land, decor } = window.game();
      for (let r = 0; r < 60; r += 1.5) for (let a = 0; a < 6.28; a += 0.4) {
        const [px, pz] = [x + Math.sin(a) * r, z + Math.cos(a) * r];
        const h = land(px, pz);
        if (h > 0.7 && Math.abs(land(px + 2, pz) - h) < 0.35 && Math.abs(land(px, pz + 2) - h) < 0.35 && decor.every((d) => Math.hypot(d.x - px, d.z - pz) > room)) return { x: px, z: pz };
      }
      return { x, z };
    },
    aim(yaw, pitch = 0.05) { const c = window.game().controls; c.yaw = yaw; c.pitch = pitch; },
    places: () => window.game().places,
    freeze() { window.game().studio.still = true; },
  };
  window.t = t;
};
