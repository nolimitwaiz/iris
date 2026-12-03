/**
 * Möbius embedding for patient memory.
 *
 * Why this surface and not a ring or a timeline:
 *
 *   u ∈ [0, 2π)  position along the patient's history
 *   v ∈ [-1, 1]  evidentiary stance — patient-reported at one edge,
 *                clinician-observed at the other
 *
 * The half-twist means the two stances are not separate sides. Walk u through a full
 * revolution and you arrive at the same moment with v inverted: the event recorded as a
 * reported symptom is re-encountered as an observed antecedent. There is no boundary
 * between what the patient said and what the clinician saw, and no root node to start
 * from — which is the property a memory graph actually wants.
 *
 * Storage stays a plain graph; (u, v) is a layout, not a data structure.
 */

export interface Vec3 { x: number; y: number; z: number }

/** Standard Möbius parameterisation, radius R, half-width w. */
export function mobiusPoint(u: number, v: number, R = 1, w = 0.4): Vec3 {
  const h = u / 2;
  const r = R + v * w * Math.cos(h);
  return {
    x: r * Math.cos(u),
    y: r * Math.sin(u),
    z: v * w * Math.sin(h),
  };
}

/**
 * Surface normal — used to shade the ribbon so the twist is legible. Computed from the
 * partial derivatives rather than approximated, otherwise the shading flips incorrectly
 * near the seam.
 */
export function mobiusNormal(u: number, v: number, R = 1, w = 0.4): Vec3 {
  const e = 1e-4;
  const p = mobiusPoint(u, v, R, w);
  const du = mobiusPoint(u + e, v, R, w);
  const dv = mobiusPoint(u, v + e, R, w);
  const a = { x: du.x - p.x, y: du.y - p.y, z: du.z - p.z };
  const b = { x: dv.x - p.x, y: dv.y - p.y, z: dv.z - p.z };
  const n = {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
  const len = Math.hypot(n.x, n.y, n.z) || 1;
  return { x: n.x / len, y: n.y / len, z: n.z / len };
}

/**
 * Walking u by 2π returns to the same physical location with stance inverted.
 * Traversal uses this: continuing forward re-reads history from the other side.
 */
export function stanceAfter(u: number, v: number, du: number): { u: number; v: number } {
  const nu = u + du;
  const loops = Math.floor(nu / (Math.PI * 2));
  return { u: nu % (Math.PI * 2), v: loops % 2 === 0 ? v : -v };
}

export function rotate(p: Vec3, ax: number, ay: number): Vec3 {
  const cy = Math.cos(ay), sy = Math.sin(ay);
  const x1 = p.x * cy - p.z * sy;
  const z1 = p.x * sy + p.z * cy;
  const cx = Math.cos(ax), sx = Math.sin(ax);
  const y2 = p.y * cx - z1 * sx;
  const z2 = p.y * sx + z1 * cx;
  return { x: x1, y: y2, z: z2 };
}

/** Weak perspective projection — enough depth cue without a matrix stack. */
export function project(p: Vec3, w: number, h: number, scale: number, dist = 3.2) {
  const f = dist / (dist - p.z);
  return { x: w / 2 + p.x * scale * f, y: h / 2 + p.y * scale * f, depth: p.z, f };
}
