/* eslint-disable react/no-unknown-property -- three.js props (position, args, attach…) are valid on react-three-fiber elements. */
/* eslint-disable react-hooks/immutability -- the renderer and the camera are changed by mutation, the react-three-fiber pattern. */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { DoubleSide, NeutralToneMapping, Raycaster, Vector2, type PerspectiveCamera } from "three";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import { GRID_SIZE, zoneAt, type GardenState } from "@/shared/garden/engine";
import type { Advantage } from "@/src/lib/gifts";
import type { Ambience } from "./garden-ambience";
import { GardenBadge } from "./garden-badges";
import { type GardenCamera } from "./garden-camera";
import { Halos, LightPools, Motes } from "./garden-effects";
import { CLEAR_VIEW } from "./garden-kit";
import { gardenGeometry } from "./garden-geometry";
import { Items, pickBoxes, placeItems } from "./garden-items";
import { createLand, gridGeometry, toCell } from "./garden-land";
import { Fish, Fountains, Petals, Sparkles, Visitors, Wind } from "./garden-life";
import { Grass, Ground, Mist, Scenery, Sky, Water, Waterfall } from "./garden-nature";
import { pickGround, pickItem } from "./garden-pick";
import { nextQuality, QUALITY, type Quality } from "./garden-quality";
import { ContactSpots, useCastShadow } from "./garden-shadows";

/** Scene shared by the native and web canvases: one natural landscape around her objects. */
export type SceneProps = {
  garden: GardenState;
  now: Date;
  selectedItemId: string | null;
  /** Construction mode: the free cells appear, and only then. */
  building: boolean;
  /** Object being placed: the cells where it may go are highlighted. */
  placing: string | null;
  onSelectItem: (itemId: string | null) => void;
  onSelectCell: (x: number, z: number) => void;
  camera: GardenCamera;
  quality: Quality;
  /** Automatic level: called when the measured fluidity asks for another one. */
  onQuality?: (quality: Quality) => void;
  reduceMotion: boolean;
  ambience: Ambience;
  /** Objects that have something for her, by catalogue name. */
  badges?: ReadonlyMap<string, Advantage["badge"]>;
  /** False when the app or the tab is not on screen: nothing is drawn. */
  active: boolean;
};

/** Keeps the palette of the catalogue: the default film look greys the pastels. */
function TrueColors() {
  const gl = useThree((state) => state.gl);
  useLayoutEffect(() => {
    gl.toneMapping = NeutralToneMapping;
  }, [gl]);
  return null;
}

/** Follows the frame time and asks for another level of detail, at most a few times. */
function Fluidity({ quality, onQuality }: { quality: Quality; onQuality: (quality: Quality) => void }) {
  const measure = useRef({ frames: 0, total: 0, wait: 2.5, changes: 0 });
  useEffect(() => {
    measure.current = { ...measure.current, frames: 0, total: 0, wait: 2.5 };
  }, [quality]);
  useFrame((_, delta) => {
    const state = measure.current;
    // The first seconds are spent building the garden; a pause is not slowness.
    if (state.wait > 0) {
      state.wait -= Math.min(delta, 0.1);
      return;
    }
    if (delta > 0.4 || state.changes >= 3) return;
    state.frames += 1;
    state.total += delta * 1000;
    if (state.frames < 120) return;
    const next = nextQuality(quality, state.total / state.frames);
    Object.assign(state, { frames: 0, total: 0, wait: 4 });
    if (next === quality) return;
    state.changes += 1;
    // Once lowered, it does not climb back: no hesitation in front of her.
    if (next === "low" || quality === "high") state.changes = 3;
    onQuality(next);
  });
  return null;
}

/** Low level: a steady 30 frames per second, which spares the battery. */
function Metronome({ rate }: { rate: number }) {
  const invalidate = useThree((state) => state.invalidate);
  useEffect(() => {
    const timer = setInterval(() => invalidate(), 1000 / rate);
    return () => clearInterval(timer);
  }, [invalidate, rate]);
  return null;
}

const NO_BIRTHS: ReadonlyMap<string, number> = new Map();

export function GardenSceneContent(props: SceneProps) {
  const { garden, now, selectedItemId, ambience, camera: rig, building, placing } = props;
  const profile = QUALITY[props.quality];
  const animate = !props.reduceMotion;
  const land = useMemo(() => createLand(garden), [garden]);
  const items = useMemo(() => placeItems(garden.items, land, now), [garden.items, land, now]);
  const boxes = useMemo(() => pickBoxes(items), [items]);
  const shadow = useCastShadow(ambience, profile.shadows);
  const clock = useThree((state) => state.clock);
  const size = useThree((state) => state.size);
  const view = useThree((state) => state.camera) as PerspectiveCamera;

  // New objects grow out of the ground; those already there when she arrives do not.
  const known = useRef<Set<string> | null>(null);
  const [born, setBorn] = useState(NO_BIRTHS);
  useEffect(() => {
    const ids = new Set(garden.items.map(({ id }) => id));
    const fresh = known.current ? [...ids].filter((id) => !known.current!.has(id)) : [];
    known.current = ids;
    if (fresh.length && fresh.length < 4 && animate) setBorn(new Map(fresh.map((id) => [id, clock.elapsedTime])));
  }, [garden.items, clock, animate]);

  useEffect(() => {
    rig.obstacles = boxes
      .filter(({ min, max }) => max[1] - min[1] > 0.7)
      .map(({ min, max }) => ({ x: (min[0] + max[0]) / 2, z: (min[2] + max[2]) / 2, radius: (max[0] - min[0]) / 2 }));
  }, [rig, boxes]);
  useFrame((_, delta) => {
    rig.step(view, delta, land.height, props.reduceMotion, size);
    CLEAR_VIEW.value = rig.mode === "walk" ? 1.6 : Math.min(rig.current.distance * 0.68, 2.9);
  });

  // The gestures layer asks what is under the finger.
  const { onSelectItem, onSelectCell } = props;
  useEffect(() => {
    const raycaster = new Raycaster();
    rig.pick = (x, y) => {
      view.updateMatrixWorld();
      raycaster.setFromCamera(new Vector2(x, y), view);
      const { origin, direction } = raycaster.ray;
      const ray = { origin: origin.toArray(), direction: direction.toArray() };
      if (placing) {
        const point = pickGround(ray, land.height);
        const [cx, cz] = point ? [toCell(point.x), toCell(point.z)] : [-1, -1];
        if (cx >= 0 && cz >= 0 && cx < GRID_SIZE && cz < GRID_SIZE) onSelectCell(cx, cz);
        return;
      }
      onSelectItem(pickItem(ray, boxes));
    };
    return () => {
      rig.pick = null;
    };
  }, [rig, view, land, boxes, placing, onSelectItem, onSelectCell]);

  const grid = useMemo(() => {
    if (!building && !placing) return null;
    const allowed = placing ? GARDEN_OBJECTS_BY_SLUG.get(placing)?.zones : undefined;
    const cells: { x: number; z: number; allowed: boolean }[] = [];
    for (let x = 0; x < GRID_SIZE; x += 1)
      for (let z = 0; z < GRID_SIZE; z += 1) {
        const zone = zoneAt(x, z);
        if (!zone || !garden.unlockedZones.includes(zone.id) || land.occupied.has(`${x}:${z}`)) continue;
        cells.push({ x, z, allowed: Boolean(allowed?.includes(zone.id)) });
      }
    return gridGeometry(land, cells);
  }, [building, placing, garden.unlockedZones, land]);
  useEffect(() => () => grid?.dispose(), [grid]);

  // Objects with their own light (lanterns, lamps, glowing plants) and the rarest ones.
  const halos = useMemo(
    () =>
      ambience.halo
        ? items.flatMap(({ shape, rarity, x, y, z, fit }): [number, number, number][] => {
            const { glow } = gardenGeometry(shape, 1, 6);
            if (!glow && rarity !== "epic" && rarity !== "legendary") return [];
            return [[x + (glow ? glow.at[0] * fit : 0), y + (glow ? Math.max(glow.at[1], 0.3) : 0.45) * fit, z]];
          })
        : [],
    [items, ambience.halo],
  );
  const selected = items.find(({ id }) => id === selectedItemId);
  const grass = garden.terrain.groundColor;
  const seed = garden.terrain.hillSeed;

  return (
    <>
      <TrueColors />
      {props.onQuality ? <Fluidity quality={props.quality} onQuality={props.onQuality} /> : null}
      {profile.cap && props.active ? <Metronome rate={profile.cap} /> : null}
      <Wind animate={animate} bloom={ambience.bloom} />
      <Sky ambience={ambience} clouds={profile.near > 0} />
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

      <Ground land={land} grass={grass} profile={profile} />
      <ContactSpots items={items} ambience={ambience} />
      <Scenery land={land} seed={seed} profile={profile} />
      <Waterfall ambience={ambience} />
      <Water land={land} ambience={ambience} profile={profile} />
      <Grass land={land} grass={grass} count={profile.grass} />
      <Mist land={land} ambience={ambience} layers={profile.near ? 3 : 1} />

      <Items items={items} near={profile.near} glow={ambience.glow} shadow={shadow} born={born} />
      <Sparkles items={items} born={born} />
      <LightPools positions={halos} strength={ambience.halo ? ambience.halo.opacity : 0} land={land} />
      <Halos ambience={ambience} positions={halos} animate={animate} />
      <Motes ambience={ambience} extent={GRID_SIZE + 3} animate={animate} economy={!profile.life} />
      {animate && profile.life ? (
        <>
          <Visitors land={land} ambience={ambience} />
          <Petals count={22} />
          <Fountains items={items} />
          {garden.unlockedZones.includes("pond") ? <Fish /> : null}
        </>
      ) : null}

      {grid ? (
        <mesh geometry={grid} renderOrder={5} raycast={() => null}>
          <meshBasicMaterial vertexColors transparent depthWrite={false} side={DoubleSide} fog={false} />
        </mesh>
      ) : null}
      {props.badges?.size
        ? items.map((item) => {
            const badge = props.badges!.get(item.slug);
            return badge ? (
              <group key={item.id} position={[item.x, item.y, item.z]}>
                <GardenBadge kind={badge} />
              </group>
            ) : null;
          })
        : null}
      {selected ? (
        <mesh
          key={`${selected.id}:${size.width}`}
          position={[selected.x, selected.y + 0.05, selected.z]}
          rotation={[-Math.PI / 2, 0, 0]}
          raycast={() => null}
        >
          <ringGeometry args={[0.52, 0.6, 40]} />
          <meshBasicMaterial color="#F0CE6B" transparent opacity={0.95} depthWrite={false} side={DoubleSide} />
        </mesh>
      ) : null}
    </>
  );
}
