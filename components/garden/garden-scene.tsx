/* eslint-disable react-hooks/immutability -- react-three-fiber moves the camera by mutating it inside useFrame (its documented pattern), outside React rendering. */
/* eslint-disable react/no-unknown-property -- three.js props (position, args, attach…) are valid on react-three-fiber elements. */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { NeutralToneMapping, type OrthographicCamera } from "three";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import { GRID_SIZE, growthStage, ZONES, zoneAt, type GardenItem, type GardenState } from "@/shared/garden/engine";
import type { GardenObject } from "@/shared/types";
import type { Advantage } from "@/src/lib/gifts";
import type { Ambience } from "./garden-ambience";
import { GardenBadge } from "./garden-badges";
import { Halos, Motes, Sky } from "./garden-effects";
import { gardenGeometry } from "./garden-geometry";
import { lighten } from "./garden-kit";
import { Alive, Ripples, Wind } from "./garden-life";
import { GardenModel } from "./garden-models";
import { Shadows } from "./garden-shadows";
import { mistGeometry, TERRAIN_MATERIAL, terrainGeometry, type TerrainTile } from "./garden-terrain";

/**
 * Scene content shared by the native and web canvases: terrain by zone,
 * locked zones veiled in mist, objects, isometric camera with smooth rotation.
 */
export type SceneProps = {
  garden: GardenState;
  now: Date;
  selectedItemId: string | null;
  /** When set, free cells of open zones are highlighted and selectable. */
  placing: boolean;
  onSelectItem: (itemId: string) => void;
  onSelectCell: (x: number, z: number) => void;
  /** Camera angle in degrees (rotated by 45° steps) and zoom factor. */
  azimuth: number;
  zoom: number;
  economy: boolean;
  reduceMotion: boolean;
  /** Fairy-tale ambience of the current time of day. */
  ambience: Ambience;
  /** Objects that have something for her, by catalogue name. */
  badges?: ReadonlyMap<string, Advantage["badge"]>;
};

/** Size of an object at its current stage, from 0.45 to 1. */
function growthScale(item: GardenItem, object: GardenObject, now: Date) {
  if (object.growthStages <= 1) return 1;
  return 0.45 + (0.55 * growthStage(item, object, now)) / (object.growthStages - 1);
}

const toWorld = (cell: number) => cell - (GRID_SIZE - 1) / 2;

function CameraRig({ azimuth, zoom, reduceMotion }: { azimuth: number; zoom: number; reduceMotion: boolean }) {
  const camera = useThree((state) => state.camera) as OrthographicCamera;
  const size = useThree((state) => state.size);
  const current = useRef({ azimuth, zoom });
  useFrame((_, delta) => {
    const target = { azimuth, zoom };
    const speed = reduceMotion ? 1 : Math.min(1, delta * 6);
    current.current.azimuth += (target.azimuth - current.current.azimuth) * speed;
    current.current.zoom += (target.zoom - current.current.zoom) * speed;
    const angle = (current.current.azimuth * Math.PI) / 180;
    camera.position.set(Math.sin(angle) * 20, 16, Math.cos(angle) * 20);
    camera.lookAt(0, 0, 0);
    camera.zoom = (Math.min(size.width, size.height) / 15) * current.current.zoom;
    camera.updateProjectionMatrix();
  });
  return null;
}

/** Keeps the palette of the catalogue: the default film look greys the pastels. */
function TrueColors() {
  const gl = useThree((state) => state.gl);
  useLayoutEffect(() => {
    gl.toneMapping = NeutralToneMapping;
  }, [gl]);
  return null;
}

function Terrain({
  garden,
  placing,
  onSelectCell,
  economy,
  ambience,
}: Pick<SceneProps, "garden" | "placing" | "onSelectCell" | "economy" | "ambience">) {
  const occupied = useMemo(() => new Set(garden.items.map((item) => `${item.x}:${item.z}`)), [garden.items]);
  const geometry = useMemo(() => {
    const lightGround = lighten(garden.terrain.groundColor, 0.14);
    const tiles: TerrainTile[] = [];
    for (let x = 0; x < GRID_SIZE; x += 1) {
      for (let z = 0; z < GRID_SIZE; z += 1) {
        const zone = zoneAt(x, z);
        if (!zone) continue;
        const open = garden.unlockedZones.includes(zone.id);
        const path = (garden.terrain.pathVariant + x + z) % 7 === 0 && zone.id === "meadow";
        const free = open && !occupied.has(`${x}:${z}`);
        const color =
          placing && free
            ? "#F4D6DA"
            : !open
              ? "#C9D6CC"
              : zone.id === "pond"
                ? "#8CCFCB"
                : path
                  ? garden.terrain.pathColor
                  : (x + z) % 2
                    ? garden.terrain.groundColor
                    : lightGround;
        const kind = !open ? "locked" : zone.id === "pond" ? "water" : path ? "path" : "grass";
        tiles.push({ x: toWorld(x), z: toWorld(z), color, kind, free });
      }
    }
    return terrainGeometry(tiles, { width: GRID_SIZE + 0.3, color: "#A98563" }, economy);
  }, [garden.unlockedZones, garden.terrain, occupied, placing, economy]);
  const mist = useMemo(() => {
    const locked = ZONES.filter((zone) => !garden.unlockedZones.includes(zone.id));
    if (!locked.length) return null;
    return mistGeometry(
      locked.map((zone) => ({
        x0: toWorld(zone.x0),
        z0: toWorld(zone.z0),
        x1: toWorld(zone.x1),
        z1: toWorld(zone.z1),
      })),
      economy,
    );
  }, [garden.unlockedZones, economy]);
  useEffect(() => () => mist?.dispose(), [mist]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <group>
      <mesh
        geometry={geometry}
        material={TERRAIN_MATERIAL}
        onClick={(event) => {
          event.stopPropagation();
          // One mesh for the whole terrain: the clicked cell comes from the hit point.
          const x = Math.round(event.point.x + (GRID_SIZE - 1) / 2);
          const z = Math.round(event.point.z + (GRID_SIZE - 1) / 2);
          if (x < 0 || z < 0 || x >= GRID_SIZE || z >= GRID_SIZE) return;
          const zone = zoneAt(x, z);
          const free = zone && garden.unlockedZones.includes(zone.id) && !occupied.has(`${x}:${z}`);
          if (placing && free) onSelectCell(x, z);
        }}
      />
      {mist ? (
        <mesh geometry={mist} raycast={() => null}>
          <meshStandardMaterial
            vertexColors
            roughness={1}
            emissive={ambience.hemisphere.sky}
            emissiveIntensity={0.22}
          />
        </mesh>
      ) : null}
    </group>
  );
}

export function GardenSceneContent(props: SceneProps) {
  const { garden, now, selectedItemId, onSelectItem, economy, ambience } = props;
  const animate = !props.reduceMotion && !economy;
  // Progressive loading: terrain first, then objects in small batches.
  const [visibleCount, setVisibleCount] = useState(0);
  useEffect(() => {
    if (visibleCount >= garden.items.length) return;
    const timer = setTimeout(() => setVisibleCount((count) => count + 6), economy ? 60 : 30);
    return () => clearTimeout(timer);
  }, [visibleCount, garden.items.length, economy]);
  // Glowing and rare objects get a soft halo at dusk and at night.
  const halos = useMemo(() => {
    if (!ambience.halo) return [];
    return garden.items.slice(0, visibleCount).flatMap((item): [number, number, number][] => {
      const object = GARDEN_OBJECTS_BY_SLUG.get(item.objectSlug);
      if (!object) return [];
      // Objects with their own light (lanterns, lamps, glowing plants) and the rarest ones.
      const { fit, glow } = gardenGeometry(object.shape, 1, 6);
      if (!glow && object.rarity !== "epic" && object.rarity !== "legendary") return [];
      return [
        [
          toWorld(item.x) + (glow ? glow.at[0] * fit : 0),
          (glow ? Math.max(glow.at[1], 0.3) : 0.45) * fit,
          toWorld(item.z),
        ],
      ];
    });
  }, [garden.items, visibleCount, ambience.halo]);
  const detail = economy ? 6 : 12;

  const shadows = useMemo(
    () =>
      garden.items.slice(0, visibleCount).flatMap((item) => {
        const object = GARDEN_OBJECTS_BY_SLUG.get(item.objectSlug);
        if (!object) return [];
        const { geometry, fit } = gardenGeometry(object.shape, growthScale(item, object, now), detail);
        return [
          {
            id: item.id,
            geometry,
            fit,
            x: toWorld(item.x),
            z: toWorld(item.z),
            rotation: (item.rotation * Math.PI) / 180,
          },
        ];
      }),
    [garden.items, visibleCount, now, detail],
  );

  // Water that ripples: a few free cells of the pond, then the ponds and lakes she placed.
  const water = useMemo(() => {
    const taken = new Set(garden.items.map((item) => `${item.x}:${item.z}`));
    const cells = garden.unlockedZones.includes("pond")
      ? [
          [9, 4],
          [11, 5],
          [10, 7],
          [9, 8],
          [11, 3],
        ]
          .filter(([x, z]) => !taken.has(`${x}:${z}`))
          .map(([x, z]) => ({ x: toWorld(x!), z: toWorld(z!), y: -0.05, size: 0.42 }))
      : [];
    const placed = garden.items.slice(0, visibleCount).flatMap((item) => {
      const shape = GARDEN_OBJECTS_BY_SLUG.get(item.objectSlug)?.shape;
      if (shape?.type !== "structure" || !["pond", "lily-pond", "lake"].includes(shape.model)) return [];
      return [{ x: toWorld(item.x), z: toWorld(item.z), y: 0.09, size: 0.4 }];
    });
    return [...cells, ...placed].slice(0, 12);
  }, [garden.items, garden.unlockedZones, visibleCount]);

  return (
    <>
      <TrueColors />
      <CameraRig azimuth={props.azimuth} zoom={props.zoom} reduceMotion={props.reduceMotion} />
      <Sky ambience={ambience} />
      <ambientLight intensity={ambience.ambient.intensity} color={ambience.ambient.color} />
      <directionalLight
        position={ambience.sun.position}
        intensity={ambience.sun.intensity}
        color={ambience.sun.color}
      />
      <directionalLight
        position={[-ambience.sun.position[0], 5, -ambience.sun.position[2]]}
        intensity={ambience.fill.intensity}
        color={ambience.fill.color}
      />
      <hemisphereLight args={[ambience.hemisphere.sky, ambience.hemisphere.ground, ambience.hemisphere.intensity]} />
      <Motes ambience={ambience} extent={GRID_SIZE} animate={animate} economy={economy} />
      <Halos ambience={ambience} positions={halos} animate={animate} />
      <Terrain
        garden={garden}
        placing={props.placing}
        onSelectCell={props.onSelectCell}
        economy={economy}
        ambience={ambience}
      />
      <Wind animate={animate} />
      <Ripples spots={water} animate={animate} />
      <Shadows items={shadows} ambience={ambience} economy={economy} />
      {garden.items.slice(0, visibleCount).map((item) => {
        const object = GARDEN_OBJECTS_BY_SLUG.get(item.objectSlug);
        if (!object) return null;
        const growth = growthScale(item, object, now);
        const selected = item.id === selectedItemId;
        const badge = props.badges?.get(item.objectSlug);
        return (
          <group
            key={item.id}
            position={[toWorld(item.x), 0, toWorld(item.z)]}
            rotation={[0, (item.rotation * Math.PI) / 180, 0]}
            onClick={(event) => {
              event.stopPropagation();
              onSelectItem(item.id);
            }}
          >
            {/* Each model is scaled to stay readable and within about one cell (see `fit`). */}
            <Alive shape={object.shape} phase={item.x * 1.7 + item.z} animate={animate}>
              <GardenModel shape={object.shape} growth={growth} detail={detail} glow={ambience.glow} />
            </Alive>
            {badge ? <GardenBadge kind={badge} /> : null}
            {selected ? (
              <mesh position={[0, 0.02, 0]} rotation={[-Math.PI / 2, 0, 0]}>
                <ringGeometry args={[0.38, 0.46, 24]} />
                <meshStandardMaterial color="#C9A84C" emissive="#C9A84C" emissiveIntensity={0.5} />
              </mesh>
            ) : null}
          </group>
        );
      })}
    </>
  );
}
