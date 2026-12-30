/* eslint-disable react/no-unknown-property -- three.js props (position, args, attach…) are valid on react-three-fiber elements. */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  BufferGeometry,
  Color,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  Vector3,
} from "three";
import { createRng } from "@/shared/random";
import type { Ambience } from "./garden-ambience";
import type { PlacedItem } from "./garden-items";
import { seconds, WIND } from "./garden-kit";
import { WATER_LEVEL, type Land } from "./garden-land";

/**
 * The garden breathes: wind, water, passing butterflies and birds, falling
 * petals, fish. Everything stops with "reduce motion"; visitors are simpler
 * and smaller than the animals she owns, and cannot be selected.
 */
export function Wind({ animate, bloom }: { animate: boolean; bloom: number }) {
  useFrame((_, delta) => {
    // Time itself stops: water and clouds become a picture.
    if (animate) WIND.time.value += Math.min(delta, 0.1);
    WIND.strength.value = animate ? 1 : 0;
    WIND.bloom.value = bloom;
  });
  return null;
}

/** Two triangles for a wing or a petal, opening from the hinge along +X. */
function wingGeometry(points: readonly (readonly [number, number])[]) {
  const geometry = new BufferGeometry();
  const positions: number[] = [];
  for (let index = 1; index < points.length - 1; index += 1)
    for (const [x, z] of [points[0]!, points[index]!, points[index + 1]!]) positions.push(x, 0, z);
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

const [matrix, position, quaternion, euler, scale] = [
  new Matrix4(),
  new Vector3(),
  new Quaternion(),
  new Euler(0, 0, 0, "YXZ"),
  new Vector3(),
];

type Pose = {
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch?: number;
  roll?: number;
  size: number;
  flip?: number;
};
function write(mesh: InstancedMesh, index: number, pose: Pose) {
  matrix.compose(
    position.set(pose.x, pose.y, pose.z),
    quaternion.setFromEuler(euler.set(pose.pitch ?? 0, pose.yaw, pose.roll ?? 0, "YXZ")),
    scale.set(pose.size * (pose.flip ?? 1), pose.size, pose.size),
  );
  mesh.setMatrixAt(index, matrix);
}

/** Creatures with two wings: each one is drawn as a left and a right wing. */
function Winged({
  count,
  outline,
  colors,
  fly,
}: {
  count: number;
  outline: readonly (readonly [number, number])[];
  colors: readonly string[];
  fly: (index: number, time: number) => Pose & { flap: number };
}) {
  const mesh = useRef<InstancedMesh>(null);
  const [geometry, material] = useMemo(
    () => [wingGeometry(outline), new MeshLambertMaterial({ side: DoubleSide, emissive: "#333333" })],
    [outline],
  );
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useEffect(() => {
    const color = new Color();
    for (let index = 0; index < count * 2; index += 1)
      mesh.current?.setColorAt(index, color.set(colors[(index >> 1) % colors.length]!));
    if (mesh.current?.instanceColor) mesh.current.instanceColor.needsUpdate = true;
  }, [count, colors]);
  useFrame(() => {
    if (!mesh.current) return;
    for (let index = 0; index < count; index += 1) {
      const pose = fly(index, seconds());
      write(mesh.current, index * 2, { ...pose, roll: pose.flap });
      write(mesh.current, index * 2 + 1, { ...pose, roll: -pose.flap, flip: -1 });
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[geometry, material, count * 2]} frustumCulled={false} raycast={() => null} />;
}

const BUTTERFLY = [
  [0, 0.02],
  [0.09, 0.1],
  [0.13, 0.05],
  [0.08, -0.01],
  [0.09, -0.07],
  [0.03, -0.08],
  [0, -0.03],
] as const;
const BIRD = [
  [0, 0.1],
  [0.28, 0.02],
  [0.62, -0.1],
  [0.3, -0.08],
  [0, -0.14],
] as const;
const BUTTERFLY_COLORS = ["#F4B6C8", "#FFF3D6", "#9AD4D0", "#C9B6E8", "#F2C879"];
const BIRD_COLORS = ["#5E6E78"];

export function Visitors({ land, ambience }: { land: Land; ambience: Ambience }) {
  const day = ambience.stars < 0.3;
  const flutter = useMemo(() => {
    const rng = createRng(9);
    const seeds = Array.from({ length: 7 }, () => [rng() * 7, rng() * 10 - 5, rng() * 10 - 5] as const);
    return (index: number, time: number) => {
      const [phase, cx, cz] = seeds[index]!;
      const t = time * 0.32 + phase;
      const at = (s: number) =>
        [cx + Math.sin(s) * 1.9 + Math.sin(s * 2.7) * 0.6, cz + Math.cos(s * 0.8) * 1.7] as const;
      const [x, z] = at(t);
      const [nx, nz] = at(t + 0.05);
      return {
        x,
        y: Math.max(land.height(x, z), WATER_LEVEL) + 0.75 + Math.sin(t * 5) * 0.16 + Math.sin(phase * 9) * 0.25,
        z,
        yaw: Math.atan2(nx - x, nz - z),
        size: 0.85,
        flap: 0.35 + Math.abs(Math.sin(time * 7 + phase)) * 0.95,
      };
    };
  }, [land]);
  const glide = useMemo(
    () => (index: number, time: number) => {
      const t = time * 0.075 + (index % 3) * 0.11 + (index > 2 ? 2.4 : 0);
      const r = 15 + (index % 3) * 1.3;
      return {
        x: Math.cos(t) * r,
        y: 6.4 + (index % 3) * 0.6 + Math.sin(t * 3) * 0.7,
        z: Math.sin(t) * r - 5,
        yaw: -t,
        size: 0.95,
        flap: Math.sin(time * 4 + index) * (Math.sin(time * 0.6 + index) > 0 ? 0.45 : 0.08),
      };
    },
    [],
  );
  if (!day) return null;
  return (
    <>
      <Winged count={7} outline={BUTTERFLY} colors={BUTTERFLY_COLORS} fly={flutter} />
      <Winged count={6} outline={BIRD} colors={BIRD_COLORS} fly={glide} />
    </>
  );
}

const PETAL = [
  [0, 0],
  [0.03, 0.02],
  [0.045, 0.06],
  [0.02, 0.095],
  [-0.02, 0.06],
] as const;

/** A few petals carried by the wind. */
export function Petals({ count }: { count: number }) {
  const mesh = useRef<InstancedMesh>(null);
  const [geometry, material, seeds] = useMemo(() => {
    const rng = createRng(31);
    return [
      wingGeometry(PETAL),
      new MeshLambertMaterial({ color: "#F6C9D4", side: DoubleSide, emissive: "#5A3A44" }),
      Array.from({ length: count }, () => [rng(), rng() * 14 - 7, rng() * 14 - 7, rng()] as const),
    ];
  }, [count]);
  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );
  useFrame(() => {
    if (!mesh.current) return;
    seeds.forEach(([phase, x, z, spin], index) => {
      const life = (seconds() * (0.045 + spin * 0.02) + phase) % 1;
      write(mesh.current!, index, {
        x: x + life * 3 + Math.sin(life * 14 + phase * 6) * 0.4,
        y: 3.6 - life * 3.9,
        z: z + Math.cos(life * 11 + phase * 9) * 0.4,
        yaw: life * 9 + phase * 6,
        pitch: Math.sin(life * 16 + spin * 6) * 0.9,
        size: 0.8 * Math.min(1, life * 10, (1 - life) * 10),
      });
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[geometry, material, count]} frustumCulled={false} raycast={() => null} />;
}

const FISH = [
  [0, 0.13],
  [0.035, 0.06],
  [0.03, -0.03],
  [0.008, -0.09],
  [0.045, -0.15],
  [0, -0.13],
  [-0.045, -0.15],
  [-0.008, -0.09],
  [-0.03, -0.03],
  [-0.035, 0.06],
] as const;

/** Koi turning in the pond, just under the surface. */
export function Fish() {
  const mesh = useRef<InstancedMesh>(null);
  const [geometry, material] = useMemo(
    () => [wingGeometry(FISH), new MeshLambertMaterial({ side: DoubleSide, emissive: "#442211" })],
    [],
  );
  useEffect(() => {
    const color = new Color();
    ["#F08A4B", "#FFF4E4", "#F2B04E", "#E9683F", "#FFD9A8"].forEach((hex, index) =>
      mesh.current?.setColorAt(index, color.set(hex)),
    );
    if (mesh.current?.instanceColor) mesh.current.instanceColor.needsUpdate = true;
    return () => {
      geometry.dispose();
      material.dispose();
    };
  }, [geometry, material]);
  useFrame(() => {
    if (!mesh.current) return;
    for (let index = 0; index < 5; index += 1) {
      const t = seconds() * (0.24 + index * 0.03) + index * 1.9;
      const [rx, rz] = [0.55 + (index % 3) * 0.32, 0.9 + (index % 2) * 0.6];
      write(mesh.current, index, {
        x: 5.5 + Math.cos(t) * rx,
        y: WATER_LEVEL - 0.05 - (index % 2) * 0.03,
        z: Math.sin(t) * rz,
        yaw: Math.atan2(-Math.sin(t) * rx, Math.cos(t) * rz) + Math.sin(seconds() * 5 + index) * 0.16,
        size: 1.25,
      });
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return <instancedMesh ref={mesh} args={[geometry, material, 5]} frustumCulled={false} raycast={() => null} />;
}

/** Height of the jet and radius of the basin, for the fountains of the catalogue. */
const JETS: Record<string, { top: number; radius: number; bowl: number }> = {
  fountain: { top: 0.98, radius: 0.34, bowl: 0.24 },
  "flower-fountain": { top: 1.08, radius: 0.36, bowl: 0.26 },
};
const DROPS = 24;

export function Fountains({ items }: { items: readonly PlacedItem[] }) {
  const mesh = useRef<InstancedMesh>(null);
  const jets = useMemo(
    () =>
      items
        .flatMap((item) => {
          const jet = item.shape.type === "structure" ? JETS[item.shape.model] : undefined;
          return jet ? [{ item, jet }] : [];
        })
        .slice(0, 6),
    [items],
  );
  useFrame(() => {
    if (!mesh.current) return;
    jets.forEach(({ item, jet }, which) => {
      for (let drop = 0; drop < DROPS; drop += 1) {
        // Six jets around the basin, four drops following each other in each.
        const jetIndex = drop % 6;
        const life = (seconds() * 0.8 + Math.floor(drop / 6) / 4 + jetIndex * 0.04) % 1;
        const yaw = (jetIndex / 6) * Math.PI * 2 + 0.4;
        const out = jet.radius * life;
        write(mesh.current!, which * DROPS + drop, {
          x: item.x + Math.cos(yaw) * out * item.fit,
          // Thrown up, then falling back in the basin.
          y: item.y + item.fit * (jet.top * 0.8 + 0.75 * life - (0.75 + jet.top * 0.8 - jet.bowl) * life * life),
          z: item.z + Math.sin(yaw) * out * item.fit,
          yaw: 0,
          size: item.fit * 0.022 * (1 - life * 0.35),
        });
      }
    });
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  if (!jets.length) return null;
  return (
    <instancedMesh
      key={jets.length}
      ref={mesh}
      args={[undefined, undefined, jets.length * DROPS]}
      frustumCulled={false}
      raycast={() => null}
    >
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color="#EAFBFF" transparent opacity={0.85} />
    </instancedMesh>
  );
}

/** Golden sparks around an object that has just arrived. */
export function Sparkles({ items, born }: { items: readonly PlacedItem[]; born: ReadonlyMap<string, number> }) {
  const mesh = useRef<InstancedMesh>(null);
  const COUNT = 22;
  useFrame(() => {
    if (!mesh.current) return;
    let latest: { item: PlacedItem; age: number } | null = null;
    for (const item of items) {
      const at = born.get(item.id);
      if (at === undefined) continue;
      const age = seconds() - at;
      if (age < 1.5 && (!latest || age < latest.age)) latest = { item, age };
    }
    mesh.current.visible = latest !== null;
    if (!latest) return;
    const { item, age } = latest;
    for (let index = 0; index < COUNT; index += 1) {
      const yaw = index * 2.399963;
      const reach = (0.25 + (index % 5) * 0.12) * (1 - Math.exp(-age * 3.2));
      write(mesh.current, index, {
        x: item.x + Math.cos(yaw) * reach,
        y: item.y + 0.2 + (index % 7) * 0.14 + age * 0.4,
        z: item.z + Math.sin(yaw) * reach,
        yaw: age * 3 + index,
        size: 0.035 * Math.max(0, 1 - age / 1.5),
      });
    }
    mesh.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <instancedMesh ref={mesh} args={[undefined, undefined, COUNT]} frustumCulled={false} raycast={() => null}>
      <octahedronGeometry args={[1, 0]} />
      <meshBasicMaterial color="#FFE08A" />
    </instancedMesh>
  );
}
