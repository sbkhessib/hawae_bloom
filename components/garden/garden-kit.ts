import {
  BufferGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  MeshStandardMaterial,
  Quaternion,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

/**
 * Shared toolkit of the garden models (see `garden-geometry.ts` and the
 * fairy-tale catalogue in `garden-fairy.ts`).
 *
 * Garden models, "Tunisian garden in miniature ceramic": matte, rounded
 * shapes; Nabeul terracotta pots for the herbs; Sidi Bou Saïd white and blue
 * on the structures; recognisable plants (lavender spikes, olive trees,
 * hoopoe…).
 *
 * Performance: every object is baked into ONE geometry with vertex colours,
 * cached by (shape, growth, detail) and shared by identical objects, with one
 * shared material. A garden of 100 objects costs about 100 draw calls instead
 * of 1,500.
 */

export type V3 = [number, number, number];

export const PALETTE = {
  stem: "#5E8C68",
  leaf: "#6F9E76",
  leafDark: "#4F7E5C",
  silver: "#A9BFA3",
  soil: "#6B4A35",
  terracotta: "#C46A44",
  terracottaRim: "#D98A5F",
  stone: "#D9D2C3",
  stoneDark: "#B7AE9C",
  water: "#8ED1D1",
  white: "#F7F5F0",
  sidiBouSaid: "#3A6E9E",
  brass: "#B58B3E",
  ink: "#2F2A28",
  wood: "#9C7651",
};

/** What stands right in front of the eye melts away instead of filling the screen (distance, in world units). */
export const CLEAR_VIEW = { value: 1 };

type Shader = Parameters<MeshStandardMaterial["onBeforeCompile"]>[0];
function clearView(shader: Shader) {
  shader.uniforms.clearing = CLEAR_VIEW;
  shader.vertexShader = shader.vertexShader
    .replace("#include <common>", "#include <common>\nvarying float vAway;")
    .replace("#include <fog_vertex>", "#include <fog_vertex>\nvAway = -mvPosition.z;");
  shader.fragmentShader = shader.fragmentShader
    .replace("#include <common>", "#include <common>\nuniform float clearing;\nvarying float vAway;")
    .replace(
      "#include <clipping_planes_fragment>",
      `#include <clipping_planes_fragment>
      float kept = smoothstep(clearing * 0.86, clearing, vAway);
      if (kept < 1.0 && fract(sin(dot(floor(gl_FragCoord.xy), vec2(12.9898, 78.233))) * 43.5453) >= kept) discard;`,
    );
}

/** Shared by every garden object: one material, colours carried by the geometry. Petals are seen from both sides. */
export const GARDEN_MATERIAL = new MeshStandardMaterial({ vertexColors: true, roughness: 0.68, side: DoubleSide });
GARDEN_MATERIAL.onBeforeCompile = clearView;
GARDEN_MATERIAL.customProgramCacheKey = () => "garden-still";

/**
 * Seconds since the app started. The clock of the 3D library goes back to zero
 * each time the garden is hidden or its quality changes: nothing may rely on it.
 */
export const seconds = () => performance.now() / 1000;

/** Shared by everything that moves: wind, water, wings (see garden-life.tsx). */
export const WIND = { time: { value: 0 }, strength: { value: 0 }, bloom: { value: 0 } };

/** The same material, moved in the vertex shader: nothing to compute for each object at each frame. */
function movingMaterial(name: string, movement: string, bloom = false) {
  const material = GARDEN_MATERIAL.clone();
  material.onBeforeCompile = (shader) => {
    clearView(shader);
    shader.uniforms.windTime = WIND.time;
    shader.uniforms.windStrength = WIND.strength;
    shader.uniforms.windBloom = WIND.bloom;
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nuniform float windTime;\nuniform float windStrength;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 windRoot = instanceMatrix[3].xyz;
        #else
          vec3 windRoot = modelMatrix[3].xyz;
        #endif
        ${movement}`,
      );
    if (bloom)
      // At night, bright petals keep a little light of their own.
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nuniform float windBloom;")
        .replace(
          "#include <emissivemap_fragment>",
          `#include <emissivemap_fragment>
          float petal = max(vColor.r, vColor.b) - vColor.g * 0.82;
          totalEmissiveRadiance += vColor.rgb * smoothstep(0.06, 0.4, petal) * windBloom;`,
        );
  };
  material.customProgramCacheKey = () => `garden-${name}`;
  return material;
}

/** Flowers, plants and trees: bending with the wind, more at the top than at the foot. */
export const PLANT_MATERIAL = movingMaterial(
  "wind",
  `float windBend = max(0.0, position.y - 0.12);
  windBend = windBend * windBend / (0.6 + windBend) * windStrength;
  transformed.x += windBend * 0.07 * sin(windTime * 1.3 + windRoot.x * 0.7 + windRoot.z * 0.4);
  transformed.z += windBend * 0.04 * sin(windTime * 1.7 + windRoot.z * 0.8 + position.y * 1.5);`,
  true,
);

/** Animals: they breathe, and look around a little. */
export const ANIMAL_MATERIAL = movingMaterial(
  "breath",
  `float breath = sin(windTime * 2.1 + windRoot.x * 1.7 + windRoot.z);
  transformed.y *= 1.0 + breath * 0.014 * windStrength;
  float look = sin(windTime * 0.35 + windRoot.x * 2.0 + windRoot.z) * 0.09 * windStrength * smoothstep(0.1, 0.3, position.y);
  transformed.xz = mat2(cos(look), sin(look), -sin(look), cos(look)) * transformed.xz;`,
);

/** Butterflies open and close their wings, the fairy mascot hovers. */
export const WING_MATERIAL = movingMaterial(
  "wings",
  `float flap = sin(windTime * 5.0 + windRoot.x * 3.0 + windRoot.z) * 0.5 + 0.5;
  transformed.y += max(0.0, abs(position.x) - 0.02) * flap * 0.9 * smoothstep(0.36, 0.44, position.y) * windStrength;`,
);
export const HOVER_MATERIAL = movingMaterial(
  "hover",
  `transformed.y += (0.05 + sin(windTime * 1.6 + windRoot.x) * 0.05) * windStrength;
  transformed.y += max(0.0, abs(position.x) - 0.16) * sin(windTime * 7.0) * 0.12 * windStrength;`,
);

/** A box with bevelled edges, which catch the light (44 triangles). */
export function chamferBox(width: number, height: number, depth: number, bevel: number): BufferGeometry {
  const half = [width / 2, height / 2, depth / 2] as const;
  const positions: number[] = [];
  /** Corner (signs) on the face of an axis: pulled back on the two others. */
  const corner = (sign: V3, axis: number): V3 =>
    [0, 1, 2].map((index) => sign[index]! * (half[index]! - (index === axis ? 0 : bevel))) as V3;
  const triangle = (a: V3, b: V3, c: V3) => {
    // Outwards, whatever the order of the corners.
    const u = [b[0] - a[0], b[1] - a[1], b[2] - a[2]] as const;
    const v = [c[0] - a[0], c[1] - a[1], c[2] - a[2]] as const;
    const out =
      (u[1] * v[2] - u[2] * v[1]) * (a[0] + b[0] + c[0]) +
      (u[2] * v[0] - u[0] * v[2]) * (a[1] + b[1] + c[1]) +
      (u[0] * v[1] - u[1] * v[0]) * (a[2] + b[2] + c[2]);
    positions.push(...a, ...(out > 0 ? b : c), ...(out > 0 ? c : b));
  };
  const signs = [-1, 1] as const;
  for (let axis = 0; axis < 3; axis += 1) {
    const [p, q] = [(axis + 1) % 3, (axis + 2) % 3];
    const make = (s: number, a: number, b: number) => {
      const sign: V3 = [0, 0, 0];
      sign[axis] = s;
      sign[p] = a;
      sign[q] = b;
      return sign;
    };
    for (const s of signs) {
      const face = [make(s, -1, -1), make(s, 1, -1), make(s, 1, 1), make(s, -1, 1)].map((sign) => corner(sign, axis));
      triangle(face[0]!, face[1]!, face[2]!);
      triangle(face[0]!, face[2]!, face[3]!);
    }
    // Edges along this axis.
    for (const a of signs)
      for (const b of signs) {
        const [start, end] = [make(-1, a, b), make(1, a, b)];
        triangle(corner(start, p), corner(end, p), corner(end, q));
        triangle(corner(start, p), corner(end, q), corner(start, q));
      }
  }
  for (const x of signs)
    for (const y of signs)
      for (const z of signs) triangle(corner([x, y, z], 0), corner([x, y, z], 1), corner([x, y, z], 2));
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

/** Repeatable value between 0 and 1 from three numbers. */
function chance(x: number, y: number, z: number) {
  const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7) * 43758.5453;
  return value - Math.floor(value);
}

/** Moves the points of a round shape in and out: a natural stone, a bush. */
function lumpy(geometry: BufferGeometry, amount: number, seed: number) {
  const position = geometry.getAttribute("position");
  for (let index = 0; index < position.count; index += 1) {
    const [x, y, z] = [position.getX(index), position.getY(index), position.getZ(index)];
    // The same point is stored several times: it must move the same way.
    const key = (value: number) => Math.round(value * 1e4) / 1e4;
    const push = 1 + (chance(key(x) + seed, key(y), key(z)) - 0.5) * amount;
    position.setXYZ(index, x * push, y * push, z * push);
  }
  geometry.computeVertexNormals();
  return geometry;
}

/** A tiny open flower: five petals around a pale heart. */
function rosette(size: number) {
  const positions: number[] = [];
  const tone: number[] = [];
  const point = (yaw: number, r: number, y: number, light: number) => {
    positions.push(Math.sin(yaw) * r, y, Math.cos(yaw) * r);
    tone.push(light);
  };
  for (let petal = 0; petal < 5; petal += 1) {
    const yaw = (petal / 5) * Math.PI * 2;
    for (const [from, to] of [
      [-0.55, 0],
      [0, 0.55],
    ] as const) {
      point(yaw, size * 0.1, 0, 1.5);
      point(yaw + from * 0.9, size * 1.15, size * 0.42, 0.94);
      point(yaw + to * 0.9, size * 1.15, size * 0.42, 0.94);
      point(yaw + from * 0.9, size * 1.15, size * 0.42, 0.94);
      point(yaw + (from + to) * 0.35, size * 1.6, size * 0.5, 1.08);
      point(yaw + to * 0.9, size * 1.15, size * 0.42, 0.94);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("tone", new Float32BufferAttribute(tone, 1));
  geometry.computeVertexNormals();
  return geometry;
}

export class Builder {
  private parts: BufferGeometry[] = [];
  private frames: Matrix4[] = [new Matrix4()];
  private color = new Color();
  private count = 0;

  constructor(private readonly segments: number) {}

  /** Low or high segment count, depending on the detail level. */
  seg(low: number, high: number) {
    return this.segments >= 10 ? high : low;
  }

  /** Runs `draw` with a local frame (position, rotation in YXZ order, scale). */
  frame(at: V3, rot: V3, draw: () => void, scale = 1) {
    const local = new Matrix4().compose(
      new Vector3(...at),
      new Quaternion().setFromEuler(new Euler(rot[0], rot[1], rot[2], "YXZ")),
      new Vector3(scale, scale, scale),
    );
    this.frames.push(new Matrix4().multiplyMatrices(this.frames[this.frames.length - 1], local));
    draw();
    this.frames.pop();
  }

  /** Full detail: hard primitives become bevelled boxes, natural stones and small flowers. */
  private refine(geometry: BufferGeometry): BufferGeometry {
    if (this.segments < 10) return geometry;
    const parameters = (geometry as { parameters?: Record<string, number> }).parameters;
    if (geometry.type === "BoxGeometry" && parameters) {
      const { width, height, depth } = parameters as { width: number; height: number; depth: number };
      const thin = Math.min(width, height, depth);
      if (thin < 0.02) return geometry;
      geometry.dispose();
      return chamferBox(width, height, depth, Math.min(thin * 0.24, 0.022));
    }
    if (geometry.type === "DodecahedronGeometry" && parameters) {
      const { radius } = parameters as { radius: number };
      geometry.dispose();
      return radius < 0.05 ? rosette(radius) : lumpy(new IcosahedronGeometry(radius, 1), 0.26, this.count);
    }
    return geometry;
  }

  add(shape: BufferGeometry, color: string, at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 = [1, 1, 1]) {
    this.count += 1;
    const geometry = this.refine(shape);
    const flat = geometry.index ? geometry.toNonIndexed() : geometry;
    if (flat !== geometry) geometry.dispose();
    flat.deleteAttribute("uv");
    // The shapes keep their own normals: round ones are smooth, boxes keep crisp edges.
    if (!flat.getAttribute("normal")) flat.computeVertexNormals();
    const local = new Matrix4().compose(
      new Vector3(...at),
      new Quaternion().setFromEuler(new Euler(rot[0], rot[1], rot[2], "YXZ")),
      new Vector3(...scale),
    );
    flat.applyMatrix4(new Matrix4().multiplyMatrices(this.frames[this.frames.length - 1], local));
    this.color.set(color);
    const count = flat.getAttribute("position").count;
    const colors = new Float32Array(count * 3);
    // Two petals or two planks are never exactly the same colour.
    const part = 1 + (chance(this.count, 3.1, 7.7) - 0.5) * 0.09;
    const tone = flat.getAttribute("tone");
    for (let index = 0; index < count; index += 1) {
      const light = part * (tone ? tone.getX(index) : 1);
      colors[index * 3] = this.color.r * light;
      colors[index * 3 + 1] = this.color.g * light;
      colors[index * 3 + 2] = this.color.b * light;
    }
    if (tone) flat.deleteAttribute("tone");
    flat.setAttribute("color", new Float32BufferAttribute(colors, 3));
    this.parts.push(flat);
    return this;
  }

  bake({ ground = true }: { ground?: boolean } = {}): BufferGeometry {
    const merged = mergeGeometries(this.parts, false) ?? new BufferGeometry();
    for (const part of this.parts) part.dispose();
    if (merged.getAttribute("position")) shade(merged, ground);
    merged.computeBoundingSphere();
    return merged;
  }
}

/**
 * Relief painted in the vertex colours, free at display time: faces turned to
 * the sky are lighter, undersides darker, and objects darken near the ground.
 */
function shade(geometry: BufferGeometry, ground: boolean) {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const color = geometry.getAttribute("color");
  let top = 0.01;
  if (ground) for (let index = 0; index < position.count; index += 1) top = Math.max(top, position.getY(index));
  const reach = Math.min(0.45, top * 0.6);
  for (let index = 0; index < position.count; index += 1) {
    const up = normal.getY(index);
    let light = up >= 0 ? 0.9 + up * 0.14 : 0.9 + up * 0.28;
    if (ground) {
      const height = Math.min(1, Math.max(0, position.getY(index) / reach));
      light *= 0.75 + 0.25 * Math.sqrt(height);
    }
    color.setXYZ(
      index,
      Math.min(1, color.getX(index) * light),
      Math.min(1, color.getY(index) * light),
      Math.min(1, color.getZ(index) * light),
    );
  }
}

// ---------------------------------------------------------------- Shared pieces

/**
 * A petal, a leaf or a wing: a curved, tapered surface along +Z from the
 * origin, hollow in the middle, darker at the base and lighter at the tip.
 */
export function blade(
  b: Builder,
  length: number,
  width: number,
  thickness: number,
  color: string,
  at: V3,
  yaw: number,
  lift: number,
) {
  const rows = b.seg(3, 5);
  const reach = length * 2;
  /** 0: a leaf or a lily; 1: a rose, a peony. */
  const round = Math.min(1, Math.max(0, (width / length - 0.4) / 0.35));
  const positions: number[] = [];
  const tone: number[] = [];
  const point = (row: number, side: number) => {
    const t = row / rows;
    const pointed = Math.pow(Math.sin(Math.PI * Math.min(0.97, 0.06 + Math.pow(t, 0.85) * 0.94)), 0.75);
    const rounded = Math.sqrt(Math.max(0.02, 1 - Math.pow(2 * Math.pow(t, 1.5) - 1, 2)));
    const half = width * (pointed + (rounded - pointed) * round);
    // Hollow along the middle; a leaf bends outwards, a round petal closes like a cup.
    const hollow = Math.abs(side) * width * 0.34 * Math.sin(Math.PI * Math.min(1, t + 0.15));
    const y = hollow + reach * (0.17 * round - 0.13) * t * t + thickness * 0.5;
    positions.push(side * half, y, reach * t);
    tone.push(0.8 + 0.28 * t + (side ? 0.05 : -0.05));
  };
  for (let row = 0; row < rows; row += 1)
    for (const side of [-1, 0]) {
      point(row, side);
      point(row + 1, side);
      point(row, side + 1);
      point(row, side + 1);
      point(row + 1, side);
      point(row + 1, side + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("tone", new Float32BufferAttribute(tone, 1));
  geometry.computeVertexNormals();
  b.add(geometry, color, at, [-lift, yaw, 0]);
}

/** A ring of blades around the Y axis. */
export function ring(
  b: Builder,
  count: number,
  options: { length: number; width: number; color: string; y: number; lift: number; offset?: number; radius?: number },
) {
  for (let index = 0; index < count; index += 1) {
    const yaw = ((index + (options.offset ?? 0)) / count) * Math.PI * 2;
    const r = options.radius ?? 0;
    blade(
      b,
      options.length,
      options.width,
      options.width * 0.25,
      options.color,
      [Math.sin(yaw) * r, options.y, Math.cos(yaw) * r],
      yaw,
      options.lift,
    );
  }
}

export function stem(b: Builder, height: number, color = PALETTE.stem, radius = 0.02) {
  b.add(new CylinderGeometry(radius * 0.8, radius, height, 5), color, [0, height / 2, 0]);
}

/** A mass of foliage: a soft, uneven heart, and real leaves standing out all around. */
export function cluster(b: Builder, radius: number, color: string, at: V3, squash = 0.85) {
  const full = b.seg(0, 1) === 1;
  const heart = lumpy(
    new IcosahedronGeometry(radius * (full ? 0.9 : 1), radius > 0.12 && full ? 2 : radius < 0.08 ? 0 : 1),
    0.2,
    radius * 91 + at[0] * 7 + at[2],
  );
  // Lit as one round volume, without facets.
  const [position, normal] = [heart.getAttribute("position"), heart.getAttribute("normal")];
  for (let index = 0; index < position.count; index += 1) {
    const out = new Vector3(position.getX(index), position.getY(index), position.getZ(index)).normalize();
    normal.setXYZ(index, out.x, out.y, out.z);
  }
  b.add(heart, full ? darken(color, 0.05) : color, at, [0, radius * 7, 0], [1, squash, 1]);
  if (!full) return;
  // Small bouquets have fewer leaves than the crown of a tree.
  const leaves = Math.round(Math.min(70, 10 + radius * 190));
  const size = Math.min(0.13, 0.018 + radius * 0.22);
  const positions: number[] = [];
  const tone: number[] = [];
  const normals: number[] = [];
  for (let index = 0; index < leaves; index += 1) {
    const up = 1 - (index + 0.5) * (1.72 / leaves);
    const yaw = index * 2.39996 + radius * 40 + at[0] * 9;
    const flat = Math.sqrt(Math.max(0, 1 - up * up));
    const out = new Vector3(Math.cos(yaw) * flat, up, Math.sin(yaw) * flat);
    const spin = chance(index, radius, at[1]) * Math.PI * 2;
    const side = new Vector3(-Math.sin(yaw), 0, Math.cos(yaw));
    const over = new Vector3().crossVectors(out, side);
    const along = side
      .clone()
      .multiplyScalar(Math.cos(spin))
      .addScaledVector(over, Math.sin(spin))
      .addScaledVector(out, 0.55);
    const across = new Vector3()
      .crossVectors(along, out)
      .normalize()
      .multiplyScalar(size * 0.52);
    along.normalize().multiplyScalar(size * (1.1 + chance(index, 2, radius) * 0.7));
    const foot = out.clone().multiplyScalar(radius * (0.86 + chance(index, 5, radius) * 0.16));
    const middle = foot
      .clone()
      .addScaledVector(along, 0.5)
      .addScaledVector(out, size * 0.18);
    const tip = foot.clone().add(along);
    const light = 0.84 + chance(index, 9, at[0]) * 0.42 + up * 0.1;
    for (const [p, l] of [
      [foot, 0.88],
      [middle.clone().add(across), 1],
      [tip, 1.12],
      [foot, 0.88],
      [tip, 1.12],
      [middle.clone().sub(across), 1],
    ] as const) {
      positions.push(p.x, p.y, p.z);
      normals.push(out.x, out.y, out.z);
      tone.push(light * l);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("tone", new Float32BufferAttribute(tone, 1));
  b.add(geometry, color, at, [0, 0, 0], [1, squash, 1]);
}

/** A trunk with a flared, rooted foot and a slight curve, striped like bark. */
export function trunk(b: Builder, height: number, foot: number, top: number, color: string, bend = 0.08) {
  const [rows, sides] = [b.seg(3, 6), b.seg(5, 9)];
  const positions: number[] = [];
  const tone: number[] = [];
  const point = (row: number, side: number) => {
    const t = row / rows;
    const angle = ((side % sides) / sides) * Math.PI * 2;
    const flare = 1 + Math.pow(1 - t, 5) * (0.55 + 0.35 * Math.cos(angle * 3 + 1));
    const bark = 1 + (chance(side % sides, 2, foot) - 0.5) * 0.18;
    const radius = (foot + (top - foot) * t) * flare * bark;
    const curve = Math.sin(t * Math.PI * 0.9) * bend * height;
    positions.push(
      Math.cos(angle) * radius + curve - Math.sin(Math.PI * 0.9) * bend * height * t,
      t * height,
      Math.sin(angle) * radius,
    );
    tone.push(side % 2 ? 0.86 : 1.1);
  };
  for (let row = 0; row < rows; row += 1)
    for (let side = 0; side < sides; side += 1) {
      point(row, side);
      point(row + 1, side);
      point(row, side + 1);
      point(row, side + 1);
      point(row + 1, side);
      point(row + 1, side + 1);
    }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("tone", new Float32BufferAttribute(tone, 1));
  geometry.computeVertexNormals();
  b.add(geometry, color);
}

/** Nabeul terracotta pot with soil; returns the soil height. */
export function pot(b: Builder, radius = 0.15) {
  const height = radius * 1.1;
  b.add(new CylinderGeometry(radius, radius * 0.72, height, b.seg(8, 12)), PALETTE.terracotta, [0, height / 2, 0]);
  b.add(new CylinderGeometry(radius * 1.12, radius * 1.08, height * 0.22, b.seg(8, 12)), PALETTE.terracottaRim, [
    0,
    height,
    0,
  ]);
  b.add(new CylinderGeometry(radius * 0.95, radius * 0.95, 0.01, b.seg(8, 12)), PALETTE.soil, [0, height + 0.005, 0]);
  return height;
}

export function lighten(hex: string, amount: number) {
  return `#${new Color(hex).lerp(new Color("#FFFFFF"), amount).getHexString()}`;
}

export function darken(hex: string, amount: number) {
  return `#${new Color(hex).lerp(new Color("#1E2A24"), amount).getHexString()}`;
}

/** A soft emissive piece drawn on top of the baked mesh (lantern glass, glowing roots…). */
export type Glow = { at: V3; radius: number; height: number; color: string };
