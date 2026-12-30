import { WATER_LEVEL } from "./garden-land";

/**
 * What a finger touches, computed from the boxes of the objects and the relief
 * (no test triangle by triangle: instant even with hundreds of objects).
 */
export type Ray = { origin: readonly [number, number, number]; direction: readonly [number, number, number] };
export type PickBox = { id: string; min: readonly [number, number, number]; max: readonly [number, number, number] };

export function rayBox({ origin, direction }: Ray, { min, max }: PickBox): number | null {
  let near = 0;
  let far = Infinity;
  for (let axis = 0; axis < 3; axis += 1) {
    const d = direction[axis]!;
    const o = origin[axis]!;
    if (Math.abs(d) < 1e-9) {
      if (o < min[axis]! || o > max[axis]!) return null;
      continue;
    }
    const a = (min[axis]! - o) / d;
    const b = (max[axis]! - o) / d;
    near = Math.max(near, Math.min(a, b));
    far = Math.min(far, Math.max(a, b));
    if (near > far) return null;
  }
  return near;
}

/** The nearest object under the ray; between overlapping ones, the one whose centre is closest to the finger. */
export function pickItem(ray: Ray, boxes: readonly PickBox[]): string | null {
  let best: { id: string; score: number } | null = null;
  for (const box of boxes) {
    const distance = rayBox(ray, box);
    if (distance === null) continue;
    const centre = [0, 1, 2].map((axis) => (box.min[axis]! + box.max[axis]!) / 2 - ray.origin[axis]!);
    const along = centre.reduce((sum, value, axis) => sum + value * ray.direction[axis]!, 0);
    const off = Math.sqrt(Math.max(0, centre.reduce((sum, value) => sum + value * value, 0) - along * along));
    const size = Math.hypot(...[0, 1, 2].map((axis) => box.max[axis]! - box.min[axis]!)) / 2;
    const score = distance + (off / Math.max(size, 0.01)) * 1.2;
    if (!best || score < best.score) best = { id: box.id, score };
  }
  return best?.id ?? null;
}

/** Point of the ground (or of the water) under the ray. */
export function pickGround(ray: Ray, height: (x: number, z: number) => number): { x: number; z: number } | null {
  const at = (t: number) => {
    const [x, y, z] = [0, 1, 2].map((axis) => ray.origin[axis]! + ray.direction[axis]! * t) as [number, number, number];
    return { x, z, above: y - Math.max(height(x, z), WATER_LEVEL) };
  };
  let previous = 0;
  for (let t = 0.2; t < 60; t += 0.2) {
    if (at(t).above > 0) {
      previous = t;
      continue;
    }
    let [low, high] = [previous, t];
    for (let step = 0; step < 8; step += 1) {
      const middle = (low + high) / 2;
      if (at(middle).above > 0) low = middle;
      else high = middle;
    }
    const { x, z } = at(high);
    return { x, z };
  }
  return null;
}
