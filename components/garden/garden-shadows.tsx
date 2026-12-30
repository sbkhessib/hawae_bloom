/* eslint-disable react/no-unknown-property -- three.js props (position, args, attach…) are valid on react-three-fiber elements. */
import { useEffect, useMemo } from "react";
import {
  BufferGeometry,
  Color,
  CustomBlending,
  EqualStencilFunc,
  Float32BufferAttribute,
  IncrementStencilOp,
  Matrix4,
  MeshBasicMaterial,
  SrcColorFactor,
  ZeroFactor,
} from "three";
import type { Ambience } from "./garden-ambience";
import { gardenGeometry } from "./garden-geometry";
import type { PlacedItem } from "./garden-items";

/**
 * Shadows without a shadow map (unreliable and costly on small phones):
 * - each object's own shape, flattened on its ground away from the sun;
 * - a soft dark spot right under it, which makes it stand on the grass.
 * Drawn right after the ground and before the objects, without depth test: the
 * relief never cuts them, the objects always cover them.
 */

/** Low suns would draw shadows across the whole garden. */
const MAX_SLOPE = 0.75;
const GROUND = 0.012;

/** Flattens the world on the ground, along the sun rays. */
export function shadowProjection(sun: readonly [number, number, number]): Matrix4 {
  const [x, y, z] = sun;
  const slope = Math.hypot(x, z) / Math.max(y, 0.01);
  const cut = slope > MAX_SLOPE ? MAX_SLOPE / slope : 1;
  const [sx, sz] = [(-x / Math.max(y, 0.01)) * cut, (-z / Math.max(y, 0.01)) * cut];
  // Rows: x' = x + sx·y, y' = GROUND, z' = z + sz·y.
  return new Matrix4().set(1, sx, 0, 0, 0, 0, 0, GROUND, 0, sz, 1, 0, 0, 0, 0, 1);
}

/** Multiplies the ground by a tint: shadows keep the colour of the grass. */
const tint = (color: string, opacity: number) => new Color("#FFFFFF").lerp(new Color(color), opacity);

export function useCastShadow(ambience: Ambience, enabled: boolean) {
  const shadow = useMemo(() => {
    if (!enabled) return null;
    const material = new MeshBasicMaterial({
      color: tint(ambience.shadow.color, ambience.shadow.opacity),
      blending: CustomBlending,
      blendSrc: ZeroFactor,
      blendDst: SrcColorFactor,
      depthTest: false,
      depthWrite: false,
      fog: false,
      toneMapped: false,
      // Each pixel is darkened once, even where shapes overlap (where the phone has a stencil buffer).
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: EqualStencilFunc,
      stencilZPass: IncrementStencilOp,
    });
    return { material, projection: shadowProjection(ambience.sun.position) };
  }, [ambience, enabled]);
  useEffect(() => () => shadow?.material.dispose(), [shadow]);
  return shadow;
}

export type Spot = { x: number; y: number; z: number; radius: number };

export const spotsOf = (items: readonly PlacedItem[]): Spot[] =>
  items.map((item) => {
    const { geometry } = gardenGeometry(item.shape, item.growth, 6);
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const box = geometry.boundingBox!;
    const radius = Math.min(0.72, (Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2) * item.fit + 0.07);
    return { x: item.x, y: item.y, z: item.z, radius };
  });

/** Soft spots under every object, in one geometry; white leaves the ground as it is. */
export function contactGeometry(spots: readonly Spot[], shadow: { color: string; opacity: number }): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const steps = 14;
  for (const { x, y, z, radius } of spots) {
    const point = (angle: number, r: number, alpha: number) => {
      positions.push(x + Math.cos(angle) * r, y + GROUND, z + Math.sin(angle) * r);
      const shade = tint(shadow.color, Math.min(1, alpha * shadow.opacity * 1.3));
      colors.push(shade.r, shade.g, shade.b);
    };
    for (let step = 0; step < steps; step += 1) {
      const [a, c] = [(step / steps) * Math.PI * 2, ((step + 1) / steps) * Math.PI * 2];
      const [inner, dark, mid] = [radius * 0.55, 0.85, 0.6];
      point(0, 0, dark);
      point(c, inner, mid);
      point(a, inner, mid);
      point(a, inner, mid);
      point(c, inner, mid);
      point(c, radius, 0);
      point(a, inner, mid);
      point(c, radius, 0);
      point(a, radius, 0);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  return geometry;
}

export function ContactSpots({ items, ambience }: { items: readonly PlacedItem[]; ambience: Ambience }) {
  const geometry = useMemo(() => contactGeometry(spotsOf(items), ambience.shadow), [items, ambience.shadow]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh geometry={geometry} renderOrder={-2} frustumCulled={false} raycast={() => null}>
      {/* Not "transparent" for the renderer: it would be drawn after the objects. */}
      <meshBasicMaterial
        vertexColors
        blending={CustomBlending}
        blendSrc={ZeroFactor}
        blendDst={SrcColorFactor}
        toneMapped={false}
        depthTest={false}
        depthWrite={false}
        fog={false}
      />
    </mesh>
  );
}
