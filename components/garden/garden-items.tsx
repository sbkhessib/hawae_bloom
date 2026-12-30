/* eslint-disable react/no-unknown-property -- three.js props (position, args, attach…) are valid on react-three-fiber elements. */

import { useFrame } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import {
  InstancedMesh,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
  type BufferGeometry,
  type Material,
  type MeshBasicMaterial,
} from "three";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import { growthStage, type GardenItem } from "@/shared/garden/engine";
import type { GardenObject, ObjectShape } from "@/shared/types";
import { gardenGeometry, type GardenGeometry } from "./garden-geometry";
import { ANIMAL_MATERIAL, GARDEN_MATERIAL, HOVER_MATERIAL, PLANT_MATERIAL, WING_MATERIAL } from "./garden-kit";
import { toWorld, type Land } from "./garden-land";
import type { PickBox } from "./garden-pick";

/**
 * Her objects. Identical ones are drawn together (one call for each model, not
 * for each object), in full detail near the camera and simplified far away.
 */
export type PlacedItem = {
  id: string;
  slug: string;
  shape: ObjectShape;
  rarity: GardenObject["rarity"];
  growth: number;
  /** Position in the world. */
  x: number;
  y: number;
  z: number;
  /** Radians. */
  turn: number;
  fit: number;
};

/** Size of an object at its current stage, from 0.45 to 1. */
function growthOf(item: GardenItem, object: GardenObject, now: Date) {
  if (object.growthStages <= 1) return 1;
  return 0.45 + (0.55 * growthStage(item, object, now)) / (object.growthStages - 1);
}

export function placeItems(items: readonly GardenItem[], land: Land, now: Date): PlacedItem[] {
  return items.flatMap((item) => {
    const object = GARDEN_OBJECTS_BY_SLUG.get(item.objectSlug);
    if (!object) return [];
    return [
      {
        id: item.id,
        slug: item.objectSlug,
        shape: object.shape,
        rarity: object.rarity,
        growth: growthOf(item, object, now),
        x: toWorld(item.x),
        y: land.itemHeight(item),
        z: toWorld(item.z),
        turn: (item.rotation * Math.PI) / 180,
        fit: gardenGeometry(object.shape, 1, 6).fit,
      },
    ];
  });
}

const boxOf = ({ geometry }: GardenGeometry) => {
  if (!geometry.boundingBox) geometry.computeBoundingBox();
  return geometry.boundingBox!;
};

/** Boxes for the finger: at least half a cell wide, so that a small flower is easy to touch. */
export function pickBoxes(items: readonly PlacedItem[]): PickBox[] {
  return items.map((item) => {
    const box = boxOf(gardenGeometry(item.shape, item.growth, 6));
    const radius = Math.min(
      0.7,
      Math.max(0.26, (Math.max(box.max.x - box.min.x, box.max.z - box.min.z) / 2) * item.fit * 0.86),
    );
    const top = Math.max(0.35, box.max.y * item.fit);
    return {
      id: item.id,
      min: [item.x - radius, item.y, item.z - radius],
      max: [item.x + radius, item.y + top, item.z + radius],
    };
  });
}

function materialOf(shape: ObjectShape): Material {
  if (shape.type === "tree" || shape.type === "plant" || (shape.type === "flower" && !shape.dome && !shape.pot))
    return PLANT_MATERIAL;
  if (shape.type !== "animal") return GARDEN_MATERIAL;
  return shape.species === "butterfly" ? WING_MATERIAL : shape.species === "fairy" ? HOVER_MATERIAL : ANIMAL_MATERIAL;
}

/** Lantern glass and glowing roots: one material for each colour. */
const glowMaterials = new Map<string, MeshStandardMaterial>();
function glowMaterial(color: string) {
  let material = glowMaterials.get(color);
  if (!material) {
    material = new MeshStandardMaterial({ color, emissive: color, transparent: true, opacity: 0.88 });
    glowMaterials.set(color, material);
  }
  return material;
}

/** An object that has just arrived grows out of the ground, with a small bounce. */
export const arrival = (age: number) => {
  if (age >= 0.9) return 1;
  if (age <= 0) return 0.01;
  const t = age / 0.9;
  return 1 + 2.1 * Math.pow(t - 1, 3) + 1.1 * Math.pow(t - 1, 2);
};

const [matrix, spot, turn, size] = [new Matrix4(), new Vector3(), new Quaternion(), new Vector3()];
const UP = new Vector3(0, 1, 0);

type GroupProps = {
  items: readonly PlacedItem[];
  near: number;
  glow: number;
  shadow: { material: MeshBasicMaterial; projection: Matrix4 } | null;
  born: ReadonlyMap<string, number>;
};

function ItemGroup({ items, near, glow, shadow, born }: GroupProps) {
  const first = items[0]!;
  const fine = near > 0 ? gardenGeometry(first.shape, first.growth, 12) : null;
  const plain = gardenGeometry(first.shape, first.growth, 6);
  const material = materialOf(first.shape);
  const meshes = {
    fine: useRef<InstancedMesh>(null),
    plain: useRef<InstancedMesh>(null),
    shadow: useRef<InstancedMesh>(null),
    glow: useRef<InstancedMesh>(null),
  };
  const next = useRef(0);
  // Everything is written again when an object, the light or the level of detail changes.
  useEffect(() => {
    next.current = 0;
  }, [items, near, shadow, born]);

  useFrame(({ camera, clock }) => {
    const now = clock.elapsedTime;
    const arriving = items.some(({ id }) => born.has(id) && now - born.get(id)! < 1);
    if (now < next.current && !arriving) return;
    next.current = now + 0.35;
    let [fineCount, plainCount] = [0, 0];
    items.forEach((item, index) => {
      const scale = item.fit * (arriving && born.has(item.id) ? arrival(now - born.get(item.id)!) : 1);
      matrix.compose(spot.set(item.x, item.y, item.z), turn.setFromAxisAngle(UP, item.turn), size.setScalar(scale));
      const close = fine && camera.position.distanceTo(spot) < near;
      if (close) meshes.fine.current?.setMatrixAt(fineCount++, matrix);
      else meshes.plain.current?.setMatrixAt(plainCount++, matrix);
      meshes.glow.current?.setMatrixAt(index, matrix);
      if (shadow && meshes.shadow.current) {
        // Flattened at the height of its own ground.
        matrix.compose(spot.set(item.x, 0, item.z), turn, size);
        matrix.premultiply(shadow.projection);
        matrix.elements[13]! += item.y;
        meshes.shadow.current.setMatrixAt(index, matrix);
      }
    });
    const show = (mesh: InstancedMesh | null, count: number) => {
      if (!mesh) return;
      mesh.count = count;
      mesh.visible = count > 0;
      mesh.instanceMatrix.needsUpdate = true;
    };
    show(meshes.fine.current, fineCount);
    show(meshes.plain.current, plainCount);
    show(meshes.shadow.current, items.length);
    show(meshes.glow.current, items.length);
  });

  const common = { raycast: () => null, dispose: null, frustumCulled: false } as const;
  const glowing = (fine ?? plain).glow;
  const flame = glowing ? glowMaterial(glowing.color) : null;
  useEffect(() => {
    if (flame) flame.emissiveIntensity = 0.9 * glow;
  }, [flame, glow]);
  const instanced = (ref: React.RefObject<InstancedMesh | null>, geometry: BufferGeometry, used: Material) => (
    <instancedMesh ref={ref} args={[geometry, used, items.length]} {...common} />
  );
  return (
    <>
      {fine ? instanced(meshes.fine, fine.geometry, material) : null}
      {instanced(meshes.plain, plain.geometry, material)}
      {shadow ? (
        <instancedMesh
          ref={meshes.shadow}
          args={[plain.geometry, shadow.material, items.length]}
          renderOrder={-1}
          {...common}
        />
      ) : null}
      {glowing && flame ? (
        <instancedMesh ref={meshes.glow} args={[undefined, flame, items.length]} {...common}>
          <cylinderGeometry
            args={[glowing.radius, glowing.radius, glowing.height, 8]}
            ref={(geometry) => {
              // Moved once inside the model: the instance matrix is that of the object.
              if (geometry && !geometry.userData.moved) {
                geometry.translate(...glowing.at);
                geometry.userData.moved = true;
              }
            }}
          />
        </instancedMesh>
      ) : null}
    </>
  );
}

export function Items({ items, near, glow, shadow, born }: GroupProps) {
  const groups = useMemo(() => {
    const byModel = new Map<string, PlacedItem[]>();
    for (const item of items) {
      const key = `${item.slug}|${item.growth.toFixed(2)}`;
      const group = byModel.get(key);
      if (group) group.push(item);
      else byModel.set(key, [item]);
    }
    return [...byModel];
  }, [items]);
  return (
    <>
      {groups.map(([key, group]) => (
        <ItemGroup
          key={`${key}|${group.length}|${near > 0}`}
          items={group}
          near={near}
          glow={glow}
          shadow={shadow}
          born={born}
        />
      ))}
    </>
  );
}
