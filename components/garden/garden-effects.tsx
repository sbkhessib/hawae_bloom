/* eslint-disable react/no-unknown-property -- three.js props (position, args, attach…) are valid on react-three-fiber elements. */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DataTexture,
  LinearFilter,
  Points,
  PointsMaterial,
  RGBAFormat,
} from "three";
import { createRng } from "@/shared/random";
import type { Ambience } from "./garden-ambience";
import { seconds } from "./garden-kit";
import { WATER_LEVEL, type Land } from "./garden-land";

/** Soft round light, generated once (no image asset). */
function makeGlowTexture() {
  const size = 64;
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const dx = (x + 0.5) / size - 0.5;
      const dy = (y + 0.5) / size - 0.5;
      const falloff = Math.max(0, 1 - Math.sqrt(dx * dx + dy * dy) * 2);
      const index = (y * size + x) * 4;
      data[index] = 255;
      data[index + 1] = 255;
      data[index + 2] = 255;
      data[index + 3] = Math.round(255 * falloff * falloff);
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

let glowTexture: DataTexture | null = null;
const getGlowTexture = () => (glowTexture ??= makeGlowTexture());

/** Fireflies in the evening, light pollen in the morning. */
export function Motes({
  ambience,
  extent,
  animate,
  economy,
}: {
  ambience: Ambience;
  extent: number;
  animate: boolean;
  economy: boolean;
}) {
  const motes = ambience.motes;
  const count = motes ? Math.round(motes.count * (economy ? 0.5 : 1)) : 0;
  const { geometry, base, phases } = useMemo(() => {
    const rng = createRng(20261219);
    const positions = new Float32Array(count * 3);
    const phase = new Float32Array(count);
    for (let index = 0; index < count; index += 1) {
      positions[index * 3] = (rng() - 0.5) * extent;
      positions[index * 3 + 1] = 0.4 + rng() * 1.8;
      positions[index * 3 + 2] = (rng() - 0.5) * extent;
      phase[index] = rng() * Math.PI * 2;
    }
    const built = new BufferGeometry();
    built.setAttribute("position", new BufferAttribute(positions.slice(), 3));
    return { geometry: built, base: positions, phases: phase };
  }, [count, extent]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const points = useRef<Points>(null);

  useFrame(() => {
    if (!points.current || !motes || !animate) return;
    const material = points.current.material as PointsMaterial;
    const time = seconds();
    const attribute = points.current.geometry.getAttribute("position") as BufferAttribute;
    for (let index = 0; index < count; index += 1) {
      const phase = phases[index]!;
      attribute.setXYZ(
        index,
        base[index * 3]! + Math.sin(time * 0.3 + phase) * 0.35,
        base[index * 3 + 1]! + Math.sin(time * 0.7 + phase * 2) * 0.18,
        base[index * 3 + 2]! + Math.cos(time * 0.25 + phase) * 0.35,
      );
    }
    attribute.needsUpdate = true;
    material.opacity = 0.75 + Math.sin(time * 1.3) * 0.2;
  });

  if (!motes || count === 0) return null;
  return (
    <points ref={points} geometry={geometry}>
      <pointsMaterial
        map={getGlowTexture()}
        color={motes.color}
        size={motes.size}
        sizeAttenuation
        transparent
        opacity={0.85}
        depthWrite={false}
        blending={AdditiveBlending}
        fog={false}
      />
    </points>
  );
}

/** Soft halos above rare objects and lanterns, at dusk and at night. */
export function Halos({
  ambience,
  positions,
  animate,
}: {
  ambience: Ambience;
  positions: [number, number, number][];
  animate: boolean;
}) {
  const geometry = useMemo(() => {
    const built = new BufferGeometry();
    built.setAttribute("position", new BufferAttribute(new Float32Array(positions.flat()), 3));
    return built;
  }, [positions]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  const material = useRef<PointsMaterial>(null);
  useFrame(() => {
    if (!material.current || !ambience.halo || !animate) return;
    material.current.opacity = ambience.halo.opacity * (0.8 + Math.sin(seconds() * 0.9) * 0.2);
  });
  if (!ambience.halo || positions.length === 0) return null;
  return (
    <points geometry={geometry}>
      <pointsMaterial
        ref={material}
        map={getGlowTexture()}
        color={ambience.halo.color}
        size={1.1}
        sizeAttenuation
        transparent
        opacity={ambience.halo.opacity}
        depthWrite={false}
        blending={AdditiveBlending}
        fog={false}
      />
    </points>
  );
}

/** Warm light on the ground around lanterns: painted, without any real lamp to calculate. */
export function LightPools({
  positions,
  strength,
  land,
}: {
  positions: [number, number, number][];
  strength: number;
  land: Land;
}) {
  const geometry = useMemo(() => {
    const [points, colors]: [number[], number[]] = [[], []];
    const steps = 20;
    for (const [x, , z] of positions) {
      // Lamps side by side share their light: the ground never turns white.
      const around = positions.filter(([ox, , oz]) => Math.hypot(ox - x, oz - z) < 2).length;
      const share = 1 / Math.sqrt(around);
      const at = (step: number, radius: number, light: number) => {
        const angle = (step / steps) * Math.PI * 2;
        const [px, pz] = [x + Math.cos(angle) * radius, z + Math.sin(angle) * radius];
        points.push(px, Math.max(land.height(px, pz), WATER_LEVEL) + 0.03, pz);
        colors.push(light * share, light * share * 0.5, light * share * 0.16);
      };
      for (let step = 0; step < steps; step += 1)
        for (const [from, to, a, b] of [
          [0, 0.5, 0.26, 0.15],
          [0.5, 1.45, 0.15, 0],
        ] as const) {
          at(step, from, a);
          at(step + 1, to, b);
          at(step, to, b);
          if (from === 0) continue;
          at(step, from, a);
          at(step + 1, from, a);
          at(step + 1, to, b);
        }
    }
    const built = new BufferGeometry();
    built.setAttribute("position", new BufferAttribute(new Float32Array(points), 3));
    built.setAttribute("color", new BufferAttribute(new Float32Array(colors), 3));
    return built;
  }, [positions, land]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  if (!positions.length || strength <= 0) return null;
  return (
    <mesh geometry={geometry} renderOrder={2} raycast={() => null}>
      <meshBasicMaterial
        vertexColors
        transparent
        opacity={strength}
        depthWrite={false}
        fog={false}
        toneMapped={false}
        blending={AdditiveBlending}
      />
    </mesh>
  );
}
