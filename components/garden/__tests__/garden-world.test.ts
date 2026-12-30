import { PerspectiveCamera } from "three";
import { ALL_GARDEN_OBJECTS, GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import { GRID_SIZE, ZONES, zoneAt, type GardenItem, type GardenState } from "@/shared/garden/engine";
import { CAMERA_MODES, DEFAULT_AZIMUTH, GardenCamera } from "../garden-camera";
import { applyTouches, readTouches } from "../garden-gestures";
import { arrival, lightOf, pickBoxes, placeItems, topOf } from "../garden-items";
import {
  createLand,
  gridGeometry,
  landGeometry,
  mistGeometry,
  soften,
  toCell,
  toWorld,
  WATER_LEVEL,
  waterGeometry,
} from "../garden-land";
import { pickGround, pickItem, type Ray } from "../garden-pick";
import { nextQuality, QUALITY } from "../garden-quality";
import { shadeAt, shadesOf } from "../garden-shadows";

/** A garden saved before this version: 52 objects, every zone open. */
function savedGarden(count = 52, pathVariant: 0 | 1 | 2 | 3 = 1, hillSeed = 1234): GardenState {
  const objects = ALL_GARDEN_OBJECTS.filter(({ kind }) => kind !== "seed");
  const items: GardenItem[] = [];
  for (let index = 0; index < count; index += 1) {
    const cell = (index * 5) % 144;
    const [x, z] = [cell % 12, Math.floor(cell / 12)];
    const allowed = objects.filter((object) => object.zones.includes(zoneAt(x, z)!.id));
    items.push({
      id: `old-${index}`,
      objectSlug: allowed[index % allowed.length]!.slug,
      x,
      z,
      rotation: 90,
      plantedAt: "2026-06-01T08:00:00.000Z",
    });
  }
  return {
    seed: 7,
    version: 3,
    terrain: { groundColor: "#A9CFA0", pathColor: "#EFE4D2", accentColor: "#F4D6DA", hillSeed, pathVariant },
    items,
    unlockedZones: ZONES.map(({ id }) => id),
  };
}
const NOW = new Date("2026-12-30T12:00:00Z");

describe("natural land", () => {
  it("shows every object of a saved garden, on its own cell and with its own identity", () => {
    const garden = savedGarden();
    const before = JSON.stringify(garden);
    const placed = placeItems(garden.items, createLand(garden), NOW);
    expect(placed).toHaveLength(52);
    placed.forEach((item, index) => {
      const saved = garden.items[index]!;
      expect([item.id, item.slug, toCell(item.x), toCell(item.z)]).toEqual([
        saved.id,
        saved.objectSlug,
        saved.x,
        saved.z,
      ]);
      expect(item.rarity).toBe(GARDEN_OBJECTS_BY_SLUG.get(saved.objectSlug)!.rarity);
    });
    // Drawing never changes what is saved.
    expect(JSON.stringify(garden)).toBe(before);
  });

  it.each([0, 1, 2, 3] as const)("lets nothing float or sink, whatever the relief (path %s)", (variant) => {
    for (const seed of [1, 99, 123456789]) {
      const garden = savedGarden(144, variant, seed);
      const land = createLand(garden);
      for (const item of garden.items) {
        const [x, z] = [toWorld(item.x), toWorld(item.z)];
        const y = land.itemHeight(item);
        const under = Math.max(land.height(x, z), WATER_LEVEL);
        expect(Math.abs(y - under)).toBeLessThan(0.02);
        // Level under its whole foot; what floats rests on the water.
        if (y <= WATER_LEVEL) continue;
        for (const [dx, dz] of [
          [0.3, 0],
          [-0.3, 0],
          [0, 0.3],
          [0, -0.3],
        ] as const)
          expect(Math.abs(land.height(x + dx, z + dz) - y)).toBeLessThan(0.06);
      }
    }
  });

  it("keeps gentle slopes in the garden, and is the same at each visit", () => {
    const garden = savedGarden(0);
    const [land, again] = [createLand(garden), createLand(garden)];
    for (let x = 0; x < GRID_SIZE - 1; x += 1)
      for (let z = 0; z < GRID_SIZE; z += 1) {
        const [a, b] = [land.height(toWorld(x), toWorld(z)), land.height(toWorld(x + 1), toWorld(z))];
        expect(again.height(toWorld(x), toWorld(z))).toBe(a);
        if (x < 7) expect(Math.abs(a - b)).toBeLessThan(0.35);
      }
  });

  it("draws the whole land in few triangles, down to the lightest level", () => {
    const land = createLand(savedGarden());
    const budget = { low: 8_000, medium: 14_000, high: 26_000 };
    for (const level of ["low", "medium", "high"] as const) {
      const geometry = landGeometry(land, QUALITY[level].step);
      expect(geometry.getIndex()!.count / 3).toBeLessThan(budget[level]);
      expect(waterGeometry(land, QUALITY[level].step).getAttribute("position").count / 3).toBeLessThan(budget[level]);
    }
  });

  it("covers closed zones with mist, and only them", () => {
    const garden = savedGarden(0);
    expect(mistGeometry(createLand(garden), 0.3)).toBeNull();
    const mist = mistGeometry(createLand({ ...garden, unlockedZones: ["meadow"] }), 0.3)!;
    const [position, veil] = [mist.getAttribute("position"), mist.getAttribute("veil")];
    let [middle, corner] = [0, 0];
    for (let index = 0; index < veil.count; index += 1) {
      const [x, z] = [position.getX(index), position.getZ(index)];
      if (Math.abs(x) < 1 && Math.abs(z) < 1) middle = Math.max(middle, veil.getX(index));
      if (x < -4 && z < -4 && x > -5.6) corner = Math.max(corner, veil.getX(index));
    }
    expect(middle).toBe(0);
    expect(corner).toBe(1);
  });

  it("outlines only the cells it is given", () => {
    const land = createLand(savedGarden(0));
    expect(gridGeometry(land, []).getAttribute("position").count).toBe(0);
    const grid = gridGeometry(land, [{ x: 5, z: 5, allowed: true }]);
    grid.computeBoundingBox();
    expect(toCell((grid.boundingBox!.min.x + grid.boundingBox!.max.x) / 2)).toBe(5);
  });
});

describe("light and shade", () => {
  const garden = savedGarden();
  const land = createLand(garden);
  const items = placeItems(garden.items, land, NOW);

  it("darkens the grass where an object casts its shadow, away from the sun", () => {
    const tree = items.find(({ shape }) => shape.type === "tree")!;
    const shades = shadesOf([tree], [6, 12, 4]);
    expect(shadeAt(shades, tree.x, tree.z)).toBeCloseTo(1);
    expect(shadeAt(shades, tree.x - 0.5, tree.z - 0.33)).toBeGreaterThan(shadeAt(shades, tree.x + 0.5, tree.z + 0.33));
    expect(shadeAt(shades, tree.x + 4, tree.z)).toBe(0);
  });

  it("lights the ground under the lamp itself, whichever way she turned it", () => {
    const lamp = items.find((item) => {
      const light = lightOf(item);
      return light && Math.hypot(light[0] - item.x, light[2] - item.z) > 0.1;
    })!;
    const place = (turn: number) => {
      const [x, , z] = lightOf({ ...lamp, turn })!;
      return [x - lamp.x, z - lamp.z] as const;
    };
    const [front, back] = [place(0), place(Math.PI)];
    expect(back[0]).toBeCloseTo(-front[0]);
    expect(back[1]).toBeCloseTo(-front[1]);
  });

  it("puts the golden mark above every object, never inside", () => {
    for (const item of items) expect(item.y + topOf(item)).toBeGreaterThanOrEqual(pickBoxes([item])[0]!.max[1] - 0.36);
  });

  it("rounds the bends of the paths without leaving their points", () => {
    const line = [
      [0, 0],
      [1, 0],
      [1, 1],
      [2, 1],
    ] as const;
    const soft = soften(line);
    for (const [x, z] of line) expect(soft.some(([a, b]) => Math.hypot(a - x, b - z) < 1e-9)).toBe(true);
    const turns = soft.slice(2).map(([x, z], index) => {
      const [[ax, az], [bx, bz]] = [soft[index]!, soft[index + 1]!];
      const turn = Math.atan2(z - bz, x - bx) - Math.atan2(bz - az, bx - ax);
      return Math.abs(Math.atan2(Math.sin(turn), Math.cos(turn)));
    });
    // The corners of the line were square (1.57); even this tight zigzag becomes a curve.
    expect(Math.max(...turns)).toBeLessThan(1);
  });
});

describe("camera", () => {
  const settle = (camera: GardenCamera, height: (x: number, z: number) => number) => {
    const view = new PerspectiveCamera();
    for (let frame = 0; frame < 240; frame += 1) camera.step(view, 1 / 60, height);
    return view;
  };

  it("never goes under the ground nor out of its limits, whatever the gestures", () => {
    const land = createLand(savedGarden());
    for (const mode of ["explore", "aerial", "build", "walk"] as const) {
      const camera = new GardenCamera();
      camera.setMode(mode);
      for (let turn = 0; turn < 40; turn += 1) {
        camera.rotate(turn * 0.7, turn % 2 ? 9 : -9);
        camera.zoom(turn % 3 ? 5 : 0.05);
        camera.pan(turn * 3, -turn * 2);
        const { position } = settle(camera, land.height);
        expect(position.y).toBeGreaterThan(Math.max(land.height(position.x, position.z), WATER_LEVEL) + 0.4);
        const { polar, distance } = CAMERA_MODES[mode];
        expect(camera.goal.polar).toBeGreaterThanOrEqual(polar[0]);
        expect(camera.goal.polar).toBeLessThanOrEqual(polar[1]);
        expect(camera.goal.distance).toBeGreaterThanOrEqual(distance[0]);
        expect(camera.goal.distance).toBeLessThanOrEqual(distance[1]);
        expect(Math.abs(camera.goal.x)).toBeLessThanOrEqual(6.2);
      }
    }
  });

  it("slides the view up while a card covers the bottom, then puts it back", () => {
    const camera = new GardenCamera();
    const view = new PerspectiveCamera(48, 0.5);
    const run = () => {
      for (let frame = 0; frame < 200; frame += 1)
        camera.step(view, 1 / 60, () => 0, false, { width: 400, height: 800 });
    };
    camera.cover(0.5);
    run();
    expect(view.view!.offsetY).toBeCloseTo(200, 0);
    camera.cover(0);
    run();
    expect(view.view?.enabled ?? false).toBe(false);
  });

  it("walks around the objects, never through them", () => {
    const camera = new GardenCamera();
    camera.obstacles = [{ x: 0, z: 3, radius: 0.5 }];
    camera.setMode("walk");
    for (let step = 0; step < 24; step += 1) {
      camera.pan(0.15, step % 2 ? 0.3 : -0.2);
      camera.rotate(0.3);
      const { position } = settle(camera, () => 0);
      expect(Math.hypot(position.x, position.z - 3)).toBeGreaterThan(1.2);
    }
  });

  it("turns all the way round, slows down gently and comes back by the shortest way", () => {
    const camera = new GardenCamera();
    camera.rotate(Math.PI * 5);
    camera.release(2);
    settle(camera, () => 0);
    expect(camera.goal.azimuth).toBeGreaterThan(DEFAULT_AZIMUTH + Math.PI * 5);
    const from = camera.goal.azimuth;
    camera.recenter();
    expect(Math.abs(camera.goal.azimuth - from)).toBeLessThanOrEqual(Math.PI + 1e-6);
    expect(Math.cos(camera.goal.azimuth)).toBeCloseTo(Math.cos(DEFAULT_AZIMUTH));
  });

  it("remembers the last view, and ignores a damaged one", () => {
    const camera = new GardenCamera();
    camera.rotate(1);
    camera.zoom(1.5);
    const saved = JSON.parse(JSON.stringify(camera.save()));
    const next = new GardenCamera();
    next.restore(saved);
    expect(next.goal).toEqual(camera.goal);
    const before = { ...next.goal };
    for (const broken of [null, 3, {}, { mode: "explore", pose: { azimuth: "x" } }, { mode: "nope", pose: before }])
      next.restore(broken);
    expect(next.goal).toEqual(before);
  });

  it("reads pinch, slide and twist without jumping", () => {
    const camera = new GardenCamera();
    const start = { ...camera.goal };
    const pair = (spread: number, x = 100) =>
      readTouches([
        { x: x - spread / 2, y: 200 },
        { x: x + spread / 2, y: 200 },
      ]);
    applyTouches(camera, pair(100), pair(150), 800);
    expect(camera.goal.distance).toBeCloseTo(start.distance / 1.5);
    applyTouches(camera, pair(100), pair(100, 160), 800);
    expect(Math.hypot(camera.goal.x, camera.goal.z)).toBeGreaterThan(0.1);
    const flat = readTouches([
      { x: 0, y: 0 },
      { x: 100, y: 0 },
    ]);
    const turned = readTouches([
      { x: 0, y: 0 },
      { x: 0, y: 100 },
    ]);
    applyTouches(camera, flat, turned, 800);
    expect(camera.goal.azimuth - start.azimuth).toBeCloseTo(Math.PI / 2);
    // While decorating, one finger slides the ground and never turns it.
    camera.setMode("build");
    const { azimuth } = camera.goal;
    applyTouches(camera, readTouches([{ x: 0, y: 0 }]), readTouches([{ x: 40, y: 30 }]), 800);
    expect(camera.goal.azimuth).toBe(azimuth);
  });
});

describe("touch", () => {
  const garden = savedGarden();
  const land = createLand(garden);
  const items = placeItems(garden.items, land, NOW);
  const from = (x: number, y: number, z: number): Ray => {
    const origin = [x + 3, y + 7, z + 5] as const;
    const length = Math.hypot(3, 7, 5);
    return { origin, direction: [-3 / length, -7 / length, -5 / length] };
  };

  it("finds the object aimed at", () => {
    const boxes = pickBoxes(items);
    const hits = items.filter((item) => {
      const box = boxes.find(({ id }) => id === item.id)!;
      return pickItem(from(item.x, (box.min[1] + box.max[1]) / 2, item.z), boxes) === item.id;
    });
    // From above, a few flowers are behind a tree.
    expect(hits.length).toBeGreaterThan(items.length * 0.85);
    expect(pickItem({ origin: [0, 5, 0], direction: [0, 1, 0] }, boxes)).toBeNull();
  });

  it("finds the cell under the finger on uneven ground", () => {
    for (let x = 0; x < GRID_SIZE; x += 1)
      for (let z = 0; z < GRID_SIZE; z += 1) {
        const [wx, wz] = [toWorld(x), toWorld(z)];
        const point = pickGround(from(wx, Math.max(land.height(wx, wz), WATER_LEVEL), wz), land.height)!;
        expect([x, z, toCell(point.x), toCell(point.z)]).toEqual([x, z, x, z]);
      }
  });
});

describe("fluidity", () => {
  it("lowers the detail on a slow phone, raises it on a fast one, and stays put in between", () => {
    expect(nextQuality("high", 45)).toBe("medium");
    expect(nextQuality("high", 27)).toBe("medium");
    expect(nextQuality("medium", 60)).toBe("low");
    expect(nextQuality("low", 90)).toBe("low");
    expect(nextQuality("medium", 16.7)).toBe("high");
    expect(nextQuality("medium", 25)).toBe("medium");
    expect(nextQuality("high", 16.7)).toBe("high");
  });

  it("lets a new object grow to its exact size", () => {
    expect(arrival(0)).toBeLessThan(0.05);
    expect(arrival(0.9)).toBe(1);
    expect(arrival(5)).toBe(1);
  });
});
