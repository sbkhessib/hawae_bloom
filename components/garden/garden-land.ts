import { BufferGeometry, Float32BufferAttribute } from "three";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import { GRID_SIZE, zoneAt, type GardenItem, type GardenState } from "@/shared/garden/engine";
import type { ObjectShape, ZoneId } from "@/shared/types";

/**
 * The land of the garden: one continuous relief, from her flower beds to the
 * hills, the pond, the stream and the sea. The 12 × 12 grid of the garden
 * engine is unchanged (saved gardens keep their positions); it is simply no
 * longer drawn. Pure functions: the same seed always gives the same land.
 */
export const WATER_LEVEL = -0.3;
/** Half-size of the relief; the sea continues beyond. */
export const LAND_EXTENT = 34;
const HALF = GRID_SIZE / 2;

export const toWorld = (cell: number) => cell - (GRID_SIZE - 1) / 2;
export const toCell = (world: number) => Math.round(world + (GRID_SIZE - 1) / 2) || 0;

const clamp01 = (value: number) => Math.min(1, Math.max(0, value));
export const smooth = (from: number, to: number, value: number) => {
  const t = clamp01((value - from) / (to - from));
  return t * t * (3 - 2 * t);
};

function hash(x: number, z: number, seed: number) {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Smooth noise between 0 and 1. */
export function noise(x: number, z: number, seed: number) {
  const [x0, z0] = [Math.floor(x), Math.floor(z)];
  const [u, v] = [smooth(0, 1, x - x0), smooth(0, 1, z - z0)];
  const top = hash(x0, z0, seed) * (1 - u) + hash(x0 + 1, z0, seed) * u;
  const bottom = hash(x0, z0 + 1, seed) * (1 - u) + hash(x0 + 1, z0 + 1, seed) * u;
  return top * (1 - v) + bottom * v;
}

type Point = readonly [number, number];

/** Distance from a point to a polyline. */
function distanceTo(line: readonly Point[], x: number, z: number) {
  let best = Infinity;
  for (let index = 1; index < line.length; index += 1) {
    const [ax, az] = line[index - 1]!;
    const [bx, bz] = line[index]!;
    const [dx, dz] = [bx - ax, bz - az];
    const t = clamp01(((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz));
    best = Math.min(best, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return best;
}

/** Foot of the waterfall, then the stream to the pond and to the sea. */
export const WATERFALL: Point = [10.2, -8.6];
const STREAM: Point[] = [
  WATERFALL,
  [8.4, -6.2],
  [7.6, -3.6],
  [6.2, -1.2],
  [6.4, 1.8],
  [7.9, 4.4],
  [9, 7.4],
  [12, 10.2],
  [17, 12.5],
  [24, 17],
  [34, 24],
];

/** Four winding paths, one for each `pathVariant` of the saved gardens. */
const PATHS: Point[][] = [
  [
    [-1.5, 13],
    [-0.6, 7],
    [0.4, 4.4],
    [-0.9, 2.4],
    [-0.4, 0.2],
    [1.3, -1.7],
    [0.8, -4],
    [-0.8, -6.4],
    [-2, -12],
  ],
  [
    [2.4, 13],
    [1.4, 7],
    [-0.2, 4.6],
    [0.7, 2.2],
    [-0.8, 0.3],
    [-1.6, -2],
    [-0.2, -4.2],
    [0.8, -6.6],
    [-0.5, -12],
  ],
  [
    [-4, 13],
    [-2.4, 7.4],
    [-1.2, 5],
    [0.9, 3],
    [1.4, 0.6],
    [-0.4, -1.3],
    [-1.4, -3.8],
    [0.2, -6.4],
    [1.6, -12],
  ],
  [
    [4, 13],
    [2.6, 7.6],
    [1.8, 5],
    [-0.4, 3.4],
    [-1.7, 1.2],
    [-0.4, -0.9],
    [1.6, -3],
    [0.4, -6.2],
    [-1.4, -12],
  ],
];

/** Rounds the corners of a line (Catmull-Rom): a path never breaks at a bend. */
export function soften(line: readonly Point[], parts = 5): Point[] {
  const soft: Point[] = [];
  for (let index = 0; index < line.length - 1; index += 1) {
    const [a, b, c, d] = [
      line[Math.max(0, index - 1)]!,
      line[index]!,
      line[index + 1]!,
      line[Math.min(line.length - 1, index + 2)]!,
    ];
    for (let part = 0; part < parts; part += 1) {
      const t = part / parts;
      const at = (axis: 0 | 1) =>
        0.5 *
        (2 * b[axis] +
          (c[axis] - a[axis]) * t +
          (2 * a[axis] - 5 * b[axis] + 4 * c[axis] - d[axis]) * t * t +
          (3 * b[axis] - a[axis] - 3 * c[axis] + d[axis]) * t * t * t);
      soft.push([at(0), at(1)]);
    }
  }
  return [...soft, line[line.length - 1]!];
}
const SOFT_STREAM = soften(STREAM);
const SOFT_PATHS = PATHS.map((path) => soften(path));

/** Things that float or stand in the water; the others get a small islet. */
const FLOATS = (shape: ObjectShape) =>
  (shape.type === "plant" && shape.form === "lotus") ||
  (shape.type === "structure" && ["pond", "lily-pond", "lake", "bridge"].includes(shape.model));

export type Ground = {
  /** Sand or trodden earth (0 to 1). */
  path: number;
  /** Damp moss, under the trees. */
  moss: number;
  /** Sand of the banks and of the terrace. */
  sand: number;
  /** Bare rock, on slopes. */
  zone: ZoneId | null;
  open: boolean;
};

export type Land = {
  height: (x: number, z: number) => number;
  ground: (x: number, z: number) => Ground;
  /** Where an object of this cell stands: on the ground, or on the water. */
  itemHeight: (item: Pick<GardenItem, "x" | "z" | "objectSlug">) => number;
  occupied: ReadonlySet<string>;
};

/** Distance outside the 12 × 12 garden, with rounded corners. */
const outside = (x: number, z: number) =>
  Math.hypot(Math.max(Math.abs(x) - HALF + 1, 0), Math.max(Math.abs(z) - HALF + 1, 0)) - 1;

/** The land before anything stands on it. */
function rawHeight(x: number, z: number, seed: number) {
  const out = outside(x, z);
  const toStream = distanceTo(SOFT_STREAM, x, z);
  // Gentle mounds in the garden: never steep, so that nothing leans.
  let height = (noise(x * 0.17 + 40, z * 0.17 + 40, seed) - 0.42) * 0.62 + (noise(x * 0.5, z * 0.5, seed) - 0.5) * 0.09;
  if (out > 0) {
    // The land opens on the sea to the north; hills everywhere else.
    const towardSea = smooth(0.45, 0.95, (-z * 0.96 - x * 0.28) / Math.max(Math.hypot(x, z), 0.01));
    const rise = smooth(1.5, 20, out) * (1.4 + noise(x * 0.09 + 9, z * 0.09, seed) * 5.2);
    // The hills open into a valley along the stream, instead of a trench.
    height += rise * (1 - towardSea) * (0.12 + 0.88 * smooth(1, 9, toStream));
    height -= towardSea * smooth(7, 17, out) * 2.4;
    // Everywhere the edge of the relief goes down to the water.
    height -= smooth(LAND_EXTENT - 10, LAND_EXTENT - 1, Math.max(Math.abs(x), Math.abs(z))) * 9;
    // The rock of the waterfall.
    const cliff = Math.hypot(x - WATERFALL[0] - 1.1, z - WATERFALL[1] + 1.5);
    height += smooth(3.4, 0.9, cliff) * 1.9;
  }
  height = Math.max(height, outside(x, z) < 6 ? -0.13 : -4);
  // Pond, with an uneven shore, and the stream.
  const shore = (noise(x * 0.9, z * 0.9, seed + 3) - 0.5) * 0.9;
  const pond = Math.hypot((x - 5.35) / 2.35, (z + 0.1) / 3.1) + shore * 0.22;
  const bed = smooth(1.12, 0.55, pond) * 0.75;
  const stream = toStream + shore * 0.35;
  const width = 0.75 + Math.max(0, x - 9) * 0.09;
  const cut = smooth(width + 0.75, width * 0.45, stream);
  if (cut > 0) height += (-0.78 - height) * cut;
  return height - bed * (height > -0.7 ? 1 : 0.2);
}

const rawCache = new Map<string, number>();
function cachedRaw(x: number, z: number, seed: number) {
  const key = `${seed}:${x}:${z}`;
  let value = rawCache.get(key);
  if (value === undefined) {
    if (rawCache.size > 60_000) rawCache.clear();
    value = rawHeight(x, z, seed);
    rawCache.set(key, value);
  }
  return value;
}

export function createLand(garden: Pick<GardenState, "terrain" | "items" | "unlockedZones">): Land {
  const seed = garden.terrain.hillSeed % 100_000;
  const path = SOFT_PATHS[garden.terrain.pathVariant] ?? SOFT_PATHS[0]!;
  const open = new Set<ZoneId>(garden.unlockedZones);
  // The ground is level under each object, whatever the slope around it.
  const pads = new Map<string, number>();
  for (const item of garden.items) {
    const natural = rawHeight(toWorld(item.x), toWorld(item.z), seed);
    const shape = GARDEN_OBJECTS_BY_SLUG.get(item.objectSlug)?.shape;
    if (shape && FLOATS(shape) && natural < WATER_LEVEL + 0.05) {
      // It rests on the water; the shore is hollowed a little if it stands half on it.
      if (natural > WATER_LEVEL - 0.06) pads.set(`${Math.round(item.x)}:${Math.round(item.z)}`, WATER_LEVEL - 0.06);
      continue;
    }
    pads.set(`${Math.round(item.x)}:${Math.round(item.z)}`, Math.max(natural, WATER_LEVEL + 0.13));
  }
  const height = (x: number, z: number) => {
    let value = cachedRaw(x, z, seed);
    if (!pads.size || Math.abs(x) > HALF + 1 || Math.abs(z) > HALF + 1) return value;
    const [cx, cz] = [toCell(x), toCell(z)];
    const level = (dx: number, dz: number) => {
      const pad = pads.get(`${cx + dx}:${cz + dz}`);
      if (pad === undefined) return;
      const near = smooth(0.78, 0.44, Math.hypot(x - toWorld(cx + dx), z - toWorld(cz + dz)));
      value += (pad - value) * near;
    };
    for (let dx = -1; dx <= 1; dx += 1) for (let dz = -1; dz <= 1; dz += 1) if (dx || dz) level(dx, dz);
    // The object standing here has the last word over its neighbours.
    level(0, 0);
    return value;
  };
  const ground = (x: number, z: number): Ground => {
    const wobble = (noise(x * 0.8 + 5, z * 0.8, seed + 1) - 0.5) * 1.5;
    // Borders between the zones wander instead of following the grid.
    const zone = zoneAt(toCell(x + wobble * 0.7), toCell(z + wobble * 0.7))?.id ?? null;
    const exact = zoneAt(toCell(x), toCell(z))?.id ?? null;
    const y = cachedRaw(x, z, seed);
    const terrace = smooth(3.1, 4.4, z + wobble * 0.5) * smooth(7.6, 6, z) * smooth(8, 6, Math.abs(x) + wobble * 0.4);
    const grove = smooth(-2.4, -3.8, x + wobble * 0.5) * smooth(4.4, 2.8, Math.abs(z) + wobble * 0.3);
    return {
      path: smooth(0.72, 0.3, distanceTo(path, x, z) + wobble * 0.12),
      moss: Math.max(grove * 0.9, smooth(9, 13, outside(x, z)) * 0.45),
      sand: Math.max(smooth(-0.1, -0.24, y), terrace * 0.62),
      zone,
      open: exact ? open.has(exact) : true,
    };
  };
  return {
    height,
    ground,
    itemHeight: (item) => {
      const pad = pads.get(`${Math.round(item.x)}:${Math.round(item.z)}`);
      return Math.max(pad ?? cachedRaw(toWorld(item.x), toWorld(item.z), seed), WATER_LEVEL);
    },
    occupied: new Set(garden.items.map((item) => `${Math.round(item.x)}:${Math.round(item.z)}`)),
  };
}

// ---------------------------------------------------------------- Meshes

/** Lines of the mesh: tight in the garden, wider and wider towards the hills. */
export function meshLines(step: number): number[] {
  const lines = [0];
  let at = 0;
  let gap = step;
  while (at < LAND_EXTENT) {
    if (at > 7.8) gap *= 1.16;
    at = Math.min(LAND_EXTENT, at + gap);
    lines.push(at);
  }
  return [
    ...lines
      .slice(1)
      .map((value) => -value)
      .reverse(),
    ...lines,
  ];
}

/** The relief: height, light painted in, and how much path, moss and sand (sharpened by the shader). */
export function landGeometry(land: Land, step: number): BufferGeometry {
  const lines = meshLines(step);
  const size = lines.length;
  const positions = new Float32Array(size * size * 3);
  const mix = new Float32Array(size * size * 4);
  for (let row = 0; row < size; row += 1)
    for (let column = 0; column < size; column += 1) {
      const [x, z] = [lines[column]!, lines[row]!];
      const index = row * size + column;
      positions.set([x, land.height(x, z), z], index * 3);
      const { path, moss, sand, open } = land.ground(x, z);
      mix.set([path, moss, sand, open ? 0 : 1], index * 4);
    }
  const indices: number[] = [];
  for (let row = 0; row < size - 1; row += 1)
    for (let column = 0; column < size - 1; column += 1) {
      const a = row * size + column;
      // Alternate diagonals: no visible direction in the slopes.
      if ((row + column) % 2) indices.push(a, a + size, a + 1, a + 1, a + size, a + size + 1);
      else indices.push(a, a + size, a + size + 1, a, a + size + 1, a + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("mixing", new Float32BufferAttribute(mix, 4));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

/** One sheet of water for the pond, the stream and the sea; `depth` gives the shore. */
export function waterGeometry(land: Land, step: number): BufferGeometry {
  // Well beyond what the camera sees: the horizon is a straight line in every direction.
  const lines = [-900, -120, ...meshLines(step * 1.4), 120, 900];
  const size = lines.length;
  const depths = lines.map((z) =>
    lines.map((x) =>
      Math.abs(x) > LAND_EXTENT || Math.abs(z) > LAND_EXTENT ? 3 : Math.min(3, WATER_LEVEL - land.height(x, z)),
    ),
  );
  const positions: number[] = [];
  const depth: number[] = [];
  const push = (row: number, column: number) => {
    positions.push(lines[column]!, WATER_LEVEL, lines[row]!);
    depth.push(depths[row]![column]!);
  };
  for (let row = 0; row < size - 1; row += 1)
    for (let column = 0; column < size - 1; column += 1) {
      const corners = [
        depths[row]![column]!,
        depths[row]![column + 1]!,
        depths[row + 1]![column]!,
        depths[row + 1]![column + 1]!,
      ];
      if (Math.max(...corners) < -0.12) continue;
      push(row, column);
      push(row + 1, column);
      push(row, column + 1);
      push(row, column + 1);
      push(row + 1, column);
      push(row + 1, column + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("depth", new Float32BufferAttribute(depth, 1));
  return geometry;
}

/** Morning mist lying on the zones still to discover; `veil` fades at the edges. */
export function mistGeometry(land: Land, lift: number): BufferGeometry | null {
  const positions: number[] = [];
  const veil: number[] = [];
  const step = 0.5;
  const steps = (GRID_SIZE + 2) / step;
  const at = (index: number) => -HALF - 1 + index * step;
  const values: number[][] = [];
  for (let row = 0; row <= steps; row += 1)
    values.push(
      Array.from({ length: steps + 1 }, (_, column) => {
        // Share of closed ground around the point: a soft border, without any straight edge.
        let closed = 0;
        for (const dx of [-0.6, 0, 0.6])
          for (const dz of [-0.6, 0, 0.6]) closed += land.ground(at(column) + dx, at(row) + dz).open ? 0 : 1;
        return closed / 9;
      }),
    );
  const push = (row: number, column: number) => {
    const [x, z] = [at(column), at(row)];
    positions.push(x, Math.max(land.height(x, z), WATER_LEVEL) + lift, z);
    veil.push(values[row]![column]!);
  };
  for (let row = 0; row < steps; row += 1)
    for (let column = 0; column < steps; column += 1) {
      const used = [
        values[row]![column]!,
        values[row]![column + 1]!,
        values[row + 1]![column]!,
        values[row + 1]![column + 1]!,
      ];
      if (Math.max(...used) === 0) continue;
      push(row, column);
      push(row + 1, column);
      push(row, column + 1);
      push(row, column + 1);
      push(row + 1, column);
      push(row + 1, column + 1);
    }
  if (!positions.length) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("veil", new Float32BufferAttribute(veil, 1));
  return geometry;
}

/** Construction mode only: a soft outline on each free cell, following the ground. */
export function gridGeometry(land: Land, cells: readonly { x: number; z: number; allowed: boolean }[]): BufferGeometry {
  const positions: number[] = [];
  const colors: number[] = [];
  const steps = 20;
  /** Rounded square. */
  const edge = (step: number, radius: number): Point => {
    const angle = (step / steps) * Math.PI * 2;
    const [c, s] = [Math.cos(angle), Math.sin(angle)];
    const k = radius / Math.pow(Math.pow(Math.abs(c), 5) + Math.pow(Math.abs(s), 5), 1 / 5);
    return [c * k, s * k];
  };
  for (const cell of cells) {
    const [cx, cz] = [toWorld(cell.x), toWorld(cell.z)];
    const push = ([x, z]: Point, alpha: number) => {
      positions.push(cx + x, Math.max(land.height(cx + x, cz + z), WATER_LEVEL) + 0.07, cz + z);
      if (cell.allowed) colors.push(0.96, 0.72, 0.78, alpha);
      else colors.push(1, 1, 1, alpha);
    };
    for (let step = 0; step < steps; step += 1) {
      const [a, b, c, d] = [edge(step, 0.44), edge(step + 1, 0.44), edge(step, 0.39), edge(step + 1, 0.39)];
      const line = cell.allowed ? 1 : 0.5;
      push(a, line);
      push(c, line);
      push(b, line);
      push(b, line);
      push(c, line);
      push(d, line);
      if (!cell.allowed) continue;
      push(c, 0.34);
      push([0, 0], 0.34);
      push(d, 0.34);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 4));
  return geometry;
}
