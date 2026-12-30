import {
  BoxGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  IcosahedronGeometry,
  OctahedronGeometry,
  SphereGeometry,
  TorusGeometry,
} from "three";
import type { ObjectShape } from "@/shared/types";
import {
  blade,
  Builder,
  cluster,
  darken,
  type Glow,
  lighten,
  PALETTE,
  pot,
  ring,
  trunk as bark,
  type V3,
} from "./garden-kit";

/**
 * "Secret Garden" models (catalogue v2): a soft fairy-tale style in the same
 * faceted miniature ceramic as the rest of the garden. The garden has one
 * opaque material, so glass (domes, bubbles, globes) is drawn as fine golden
 * or pearly ribs rather than transparent surfaces; real light comes from the
 * optional `Glow` piece.
 */

const GOLD = "#C9A84C";
const GOLD_LIGHT = "#E8C35A";
const MOSS = "#7FA27C";

/** Half-circle rib in the XY plane, rotated around Y (domes, globes). */
function rib(b: Builder, radius: number, color: string, y: number, yaw: number, tube = 0.007) {
  b.add(new TorusGeometry(radius, tube, 3, b.seg(8, 14), Math.PI), color, [0, y, 0], [0, yaw, 0]);
}

/** A "glass" sphere drawn as crossing rings. */
function glassSphere(b: Builder, radius: number, y: number, color: string) {
  const ribs = b.seg(3, 4);
  for (let index = 0; index < ribs; index += 1)
    b.add(new TorusGeometry(radius, 0.008, 3, b.seg(12, 20)), color, [0, y, 0], [0, (index / ribs) * Math.PI, 0]);
  b.add(new TorusGeometry(radius, 0.008, 3, b.seg(12, 20)), color, [0, y, 0], [Math.PI / 2, 0, 0]);
}

/** Small blossoms (faceted dots) around a ring. */
function blossoms(b: Builder, count: number, radius: number, y: number, colors: string[], size = 0.03) {
  for (let index = 0; index < count; index += 1) {
    const yaw = (index / count) * Math.PI * 2;
    b.add(new DodecahedronGeometry(size, 0), colors[index % colors.length]!, [
      Math.sin(yaw) * radius,
      y,
      Math.cos(yaw) * radius,
    ]);
  }
}

/** A tuft of grass, under floating or small objects. */
function tuft(b: Builder, radius = 0.12) {
  b.add(new CylinderGeometry(radius, radius * 1.1, 0.03, b.seg(7, 10)), PALETTE.leafDark, [0, 0.015, 0]);
  for (let index = 0; index < 5; index += 1)
    blade(b, 0.07, 0.015, 0.004, PALETTE.leaf, [0, 0.02, 0], (index / 5) * Math.PI * 2, 1.1);
}

// ---------------------------------------------------------------- Trees

export function fairyTree(
  b: Builder,
  shape: Extract<ObjectShape, { type: "tree" }>,
  growth: number,
  rng: () => number,
): Glow | null {
  // Tree of life: flared trunk, golden roots spreading on the ground, wide crown, golden fruit.
  const height = shape.height * (0.4 + 0.6 * growth);
  const trunk = height * 0.42;
  const roots = shape.fruitColor ?? GOLD_LIGHT;
  bark(b, trunk * 1.06, height * 0.1, height * 0.055, shape.trunkColor);
  for (let index = 0; index < 6; index += 1) {
    const yaw = (index / 6) * Math.PI * 2 + 0.3;
    b.add(
      new ConeGeometry(height * 0.035, height * 0.3, 4),
      index % 2 ? roots : darken(roots, 0.15),
      [Math.sin(yaw) * height * 0.13, 0.02, Math.cos(yaw) * height * 0.13],
      [Math.PI / 2 - 0.12, yaw, 0],
    );
  }
  for (const side of [-1, 1])
    b.add(
      new CylinderGeometry(height * 0.025, height * 0.04, height * 0.2, 5),
      shape.trunkColor,
      [side * height * 0.08, trunk * 0.95, 0],
      [0, 0, -side * 0.7],
    );
  const clumps = b.seg(7, 11);
  cluster(b, height * 0.24, shape.crownColor, [0, trunk + height * 0.22, 0], 0.75);
  for (let index = 0; index < clumps; index += 1) {
    const yaw = (index / clumps) * Math.PI * 2 + rng() * 0.4;
    const r = height * (0.2 + rng() * 0.08);
    cluster(
      b,
      height * (0.12 + rng() * 0.05),
      index % 3 === 0
        ? lighten(shape.crownColor, 0.2)
        : index % 3 === 1
          ? shape.crownColor
          : darken(shape.crownColor, 0.12),
      [Math.sin(yaw) * r, trunk + height * (0.1 + rng() * 0.2), Math.cos(yaw) * r],
      0.7,
    );
  }
  if (growth >= 0.75)
    for (let index = 0; index < b.seg(6, 10); index += 1) {
      const yaw = rng() * Math.PI * 2;
      b.add(new SphereGeometry(0.03, 5, 4), roots, [
        Math.sin(yaw) * height * 0.27,
        trunk + height * (0.08 + rng() * 0.22),
        Math.cos(yaw) * height * 0.27,
      ]);
    }
  return shape.glow ? { at: [0, 0.012, 0], radius: height * 0.2, height: 0.012, color: shape.glow } : null;
}

// ---------------------------------------------------------------- Magical plants

export function fairyPlant(
  b: Builder,
  shape: Extract<ObjectShape, { type: "plant" }>,
  growth: number,
  rng: () => number,
): Glow | null {
  const height = shape.height * (0.4 + 0.6 * growth);
  const mature = growth >= 0.75;
  const accent = shape.accent ?? "#FFFFFF";
  switch (shape.form) {
    case "fern": {
      // Arching fronds from a heart, each with paired leaflets; pale tips.
      const fronds = b.seg(6, 9);
      for (let index = 0; index < fronds; index += 1) {
        const yaw = (index / fronds) * Math.PI * 2 + rng() * 0.3;
        b.frame([0, 0.02, 0], [-0.75 - rng() * 0.25, yaw, 0], () => {
          b.add(new CylinderGeometry(0.006, 0.009, height, 4), PALETTE.stem, [0, height / 2, 0]);
          const leaflets = b.seg(4, 7);
          for (let leaf = 1; leaf <= leaflets; leaf += 1) {
            const y = (height * leaf) / (leaflets + 1);
            const size = 0.06 * (1 - leaf / (leaflets + 2));
            const color =
              leaf === leaflets ? lighten(shape.color, 0.35) : leaf % 2 ? shape.color : darken(shape.color, 0.1);
            for (const side of [-1, 1])
              b.add(
                new SphereGeometry(1, 4, 3),
                color,
                [side * size * 0.8, y, 0],
                [0, 0, side * 0.6],
                [size, 0.012, size * 0.4],
              );
          }
        });
      }
      b.add(new SphereGeometry(0.05, 6, 4), darken(shape.color, 0.2), [0, 0.03, 0], [0, 0, 0], [1, 0.6, 1]);
      return null;
    }
    case "mushroom": {
      // A large blush mushroom with gold speckles and two little ones; glowing gills.
      const grow = 0.5 + 0.5 * growth;
      const caps: [number, number, number][] = [
        [0, 0, 1],
        [0.13, 0.06, 0.45],
        [-0.1, -0.09, 0.55],
      ];
      for (const [x, z, size] of caps) {
        const s = size * grow;
        const stemHeight = 0.24 * s;
        b.add(new CylinderGeometry(0.035 * s, 0.05 * s, stemHeight, b.seg(6, 9)), "#F7F1E6", [x, stemHeight / 2, z]);
        b.add(
          new SphereGeometry(0.15 * s, b.seg(8, 12), b.seg(4, 6), 0, Math.PI * 2, 0, Math.PI / 2),
          shape.color,
          [x, stemHeight * 0.92, z],
          [0, 0, 0],
          [1, 0.75, 1],
        );
        if (mature || size === 1)
          for (let dot = 0; dot < (size === 1 ? 7 : 3); dot += 1) {
            const yaw = rng() * Math.PI * 2;
            const up = 0.35 + rng() * 0.5;
            b.add(new SphereGeometry(0.014 * s + 0.004, 4, 3), accent, [
              x + Math.sin(yaw) * Math.cos(up) * 0.15 * s,
              stemHeight * 0.92 + Math.sin(up) * 0.11 * s,
              z + Math.cos(yaw) * Math.cos(up) * 0.15 * s,
            ]);
          }
      }
      tuft(b, 0.16);
      return shape.glow ? { at: [0, 0.22 * grow, 0], radius: 0.12 * grow, height: 0.012, color: shape.glow } : null;
    }
    case "ivy": {
      // A low stone wall with ivy climbing it, small cream flowers.
      const wall = 0.55;
      b.add(new BoxGeometry(0.7, wall, 0.12), PALETTE.stone, [0, wall / 2, -0.12]);
      b.add(new BoxGeometry(0.74, 0.04, 0.15), PALETTE.stoneDark, [0, wall + 0.02, -0.12]);
      const leaves = Math.round(b.seg(10, 16) * (0.5 + 0.5 * growth));
      for (let index = 0; index < leaves; index += 1) {
        const x = (rng() - 0.5) * 0.62;
        const y = rng() * height * 0.85 + 0.04;
        b.add(
          new DodecahedronGeometry(0.036, 0),
          index % 2 ? shape.color : darken(shape.color, 0.15),
          [x, y, -0.05],
          [0, rng(), 0.3],
        );
        if (mature && index % 3 === 0) b.add(new DodecahedronGeometry(0.018, 0), accent, [x + 0.02, y + 0.02, -0.02]);
      }
      return null;
    }
    case "cactus": {
      // Pastel cactus in a pot, arms tipped with small crystals.
      const soil = pot(b, 0.13);
      const body = height * 0.85;
      b.add(new CylinderGeometry(0.07, 0.08, body, b.seg(7, 10)), shape.color, [0, soil + body / 2, 0]);
      b.add(new SphereGeometry(0.07, b.seg(7, 10), 4, 0, Math.PI * 2, 0, Math.PI / 2), shape.color, [
        0,
        soil + body,
        0,
      ]);
      for (const side of [-1, 1]) {
        const y = soil + body * (side > 0 ? 0.55 : 0.4);
        b.add(new CylinderGeometry(0.035, 0.035, 0.08, 6), shape.color, [side * 0.09, y, 0], [0, 0, side * 1.3]);
        b.add(new CylinderGeometry(0.035, 0.035, 0.12, 6), shape.color, [side * 0.13, y + 0.07, 0]);
        if (mature) b.add(new OctahedronGeometry(0.035, 0), accent, [side * 0.13, y + 0.16, 0], [0, 0, 0], [1, 1.6, 1]);
      }
      if (mature) b.add(new OctahedronGeometry(0.045, 0), accent, [0, soil + body + 0.09, 0], [0, 0, 0], [1, 1.7, 1]);
      return null;
    }
    case "lotus": {
      // A pink lotus on a floating leaf, on a small disc of water.
      b.add(new CylinderGeometry(0.34, 0.34, 0.02, b.seg(10, 16)), PALETTE.water, [0, 0.01, 0]);
      b.add(
        new CylinderGeometry(0.2, 0.2, 0.015, b.seg(10, 16), 1, false, 0.3, Math.PI * 1.8),
        shape.accent ?? PALETTE.leaf,
        [0, 0.03, 0],
      );
      const open = 0.4 + 0.6 * growth;
      b.frame([0, 0.04, 0], [0, 0, 0], () => {
        ring(b, 8, { length: 0.09 * open, width: 0.04, color: lighten(shape.color, 0.25), y: 0, lift: 0.5 });
        ring(b, 8, { length: 0.08 * open, width: 0.035, color: shape.color, y: 0.01, lift: 1.0, offset: 0.5 });
        ring(b, 5, { length: 0.05 * open, width: 0.03, color: darken(shape.color, 0.05), y: 0.02, lift: 1.35 });
        b.add(new CylinderGeometry(0.025, 0.02, 0.025, 8), GOLD_LIGHT, [0, 0.03, 0]);
      });
      return shape.glow ? { at: [0, 0.075, 0], radius: 0.022, height: 0.03, color: shape.glow } : null;
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- Ladybug

export function ladybug(b: Builder, shape: Extract<ObjectShape, { type: "animal" }>) {
  // Resting on a wide leaf; red shell with golden spots.
  b.add(new SphereGeometry(1, 7, 3), PALETTE.leaf, [0, 0.02, 0], [0, 0.5, 0], [0.26, 0.02, 0.16]);
  b.add(new BoxGeometry(0.005, 0.01, 0.4), PALETTE.leafDark, [0, 0.04, 0], [0, 0.5 + Math.PI / 2, 0]);
  b.frame([0, 0.045, 0], [0, 0.4, 0], () => {
    b.add(
      new SphereGeometry(0.1, b.seg(8, 12), 5, 0, Math.PI * 2, 0, Math.PI / 2),
      shape.color,
      [0, 0, 0],
      [0, 0, 0],
      [1, 0.8, 1.2],
    );
    b.add(new BoxGeometry(0.006, 0.085, 0.23), PALETTE.ink, [0, 0.04, 0]);
    b.add(new SphereGeometry(0.05, 7, 5), PALETTE.ink, [0, 0.02, 0.12], [0, 0, 0], [1, 0.8, 0.9]);
    for (const side of [-1, 1]) {
      b.add(new SphereGeometry(0.012, 4, 3), PALETTE.white, [side * 0.025, 0.04, 0.155]);
      for (const [x, z] of [
        [0.045, 0.05],
        [0.06, -0.04],
        [0.03, -0.09],
      ] as const)
        b.add(new SphereGeometry(0.016, 5, 3), GOLD_LIGHT, [side * x, 0.07 - Math.abs(z) * 0.15, z]);
      for (let leg = 0; leg < 3; leg += 1)
        b.add(
          new BoxGeometry(0.05, 0.008, 0.008),
          PALETTE.ink,
          [side * 0.1, 0.005, 0.05 - leg * 0.05],
          [0, 0, side * -0.4],
        );
    }
  });
}

// ---------------------------------------------------------------- Structures

export function fairyStructure(b: Builder, shape: Extract<ObjectShape, { type: "structure" }>): Glow | null {
  const round = b.seg(8, 16);
  const accent = shape.accent ?? GOLD;
  switch (shape.model) {
    case "flower-fountain": {
      // Three stone tiers, water in each basin, a flowering vine around the base.
      const tiers: [number, number][] = [
        [0.44, 0.2],
        [0.28, 0.52],
        [0.15, 0.78],
      ];
      b.add(new CylinderGeometry(0.46, 0.48, 0.06, round), darken(shape.color, 0.1), [0, 0.03, 0]);
      for (const [radius, y] of tiers) {
        b.add(new CylinderGeometry(radius, radius * 0.75, 0.1, round), shape.color, [0, y, 0]);
        b.add(new CylinderGeometry(radius * 0.88, radius * 0.88, 0.01, round), PALETTE.water, [0, y + 0.05, 0]);
      }
      b.add(new CylinderGeometry(0.05, 0.07, 0.75, b.seg(6, 9)), shape.color, [0, 0.42, 0]);
      b.add(new SphereGeometry(0.04, 6, 4), GOLD, [0, 0.88, 0]);
      for (let index = 0; index < b.seg(8, 12); index += 1) {
        const yaw = (index / b.seg(8, 12)) * Math.PI * 2;
        const y = 0.12 + (index % 3) * 0.06;
        cluster(b, 0.045, index % 2 ? PALETTE.leaf : PALETTE.leafDark, [Math.sin(yaw) * 0.45, y, Math.cos(yaw) * 0.45]);
        if (index % 2 === 0)
          b.add(new DodecahedronGeometry(0.028, 0), index % 4 ? accent : PALETTE.white, [
            Math.sin(yaw) * 0.49,
            y + 0.03,
            Math.cos(yaw) * 0.49,
          ]);
      }
      return null;
    }
    case "pergola": {
      // Four wooden posts, crossed beams, climbing roses.
      for (const x of [-0.36, 0.36])
        for (const z of [-0.3, 0.3]) b.add(new BoxGeometry(0.05, 0.8, 0.05), shape.color, [x, 0.4, z]);
      for (const z of [-0.3, 0.3]) b.add(new BoxGeometry(0.86, 0.05, 0.06), darken(shape.color, 0.1), [0, 0.82, z]);
      for (let beam = 0; beam < 5; beam += 1)
        b.add(new BoxGeometry(0.04, 0.04, 0.74), shape.color, [-0.36 + beam * 0.18, 0.87, 0]);
      for (let index = 0; index < b.seg(10, 16); index += 1) {
        const top = index % 2 === 0;
        const x = top ? -0.36 + (index % 5) * 0.18 : index % 4 < 2 ? -0.36 : 0.36;
        const z = top ? -0.25 + ((index * 7) % 6) * 0.1 : index % 3 ? -0.3 : 0.3;
        const y = top ? 0.9 : 0.15 + ((index * 5) % 6) * 0.1;
        cluster(b, 0.06, index % 3 ? PALETTE.leaf : PALETTE.leafDark, [x, y, z]);
        if (index % 2)
          b.add(new DodecahedronGeometry(0.03, 0), index % 4 === 1 ? accent : lighten(accent, 0.35), [
            x + 0.03,
            y + 0.04,
            z,
          ]);
      }
      // A bench under the roses.
      b.add(new BoxGeometry(0.5, 0.04, 0.14), PALETTE.wood, [0, 0.22, 0]);
      for (const x of [-0.2, 0.2]) b.add(new BoxGeometry(0.04, 0.2, 0.1), PALETTE.wood, [x, 0.1, 0]);
      return null;
    }
    case "pavilion": {
      // Octagonal teal glass pavilion with golden columns and a ribbed dome.
      b.add(new CylinderGeometry(0.5, 0.52, 0.08, 8), PALETTE.stone, [0, 0.04, 0]);
      for (let side = 0; side < 8; side += 1) {
        const yaw = (side / 8) * Math.PI * 2;
        b.add(new CylinderGeometry(0.022, 0.026, 0.6, 6), accent, [Math.sin(yaw) * 0.4, 0.38, Math.cos(yaw) * 0.4]);
        if (side % 4 !== 0) {
          const mid = yaw + Math.PI / 8;
          b.add(
            new BoxGeometry(0.28, 0.42, 0.012),
            lighten(shape.color, 0.45),
            [Math.sin(mid) * 0.37, 0.32, Math.cos(mid) * 0.37],
            [0, mid, 0],
          );
        }
      }
      b.add(new CylinderGeometry(0.46, 0.46, 0.06, 8), accent, [0, 0.71, 0]);
      b.add(
        new SphereGeometry(0.4, 8, b.seg(4, 6), 0, Math.PI * 2, 0, Math.PI / 2),
        shape.color,
        [0, 0.74, 0],
        [0, Math.PI / 8, 0],
      );
      for (let index = 0; index < 4; index += 1) rib(b, 0.405, accent, 0.74, (index / 4) * Math.PI, 0.012);
      b.add(new ConeGeometry(0.05, 0.16, 6), accent, [0, 1.2, 0]);
      b.add(new SphereGeometry(0.03, 5, 4), GOLD_LIGHT, [0, 1.3, 0]);
      return { at: [0, 0.6, 0], radius: 0.06, height: 0.1, color: "#FFE6A8" };
    }
    case "cottage": {
      // Fairy cottage: cream walls, round door, lit windows, living roof in flower.
      b.add(new BoxGeometry(0.62, 0.42, 0.5), shape.color, [0, 0.21, 0]);
      b.add(new BoxGeometry(0.16, 0.26, 0.02), PALETTE.wood, [0, 0.13, 0.255]);
      b.add(
        new CylinderGeometry(0.08, 0.08, 0.02, 10, 1, false, -Math.PI / 2, Math.PI),
        PALETTE.wood,
        [0, 0.26, 0.255],
        [Math.PI / 2, 0, 0],
      );
      for (const x of [-0.2, 0.2]) {
        b.add(new BoxGeometry(0.11, 0.11, 0.02), "#FFE9A8", [x, 0.25, 0.255]);
        b.add(new BoxGeometry(0.13, 0.02, 0.04), PALETTE.white, [x, 0.19, 0.26]);
      }
      for (const side of [-1, 1])
        b.add(new BoxGeometry(0.72, 0.05, 0.4), MOSS, [0, 0.55, side * 0.15], [side * 0.62, 0, 0]);
      b.add(new BoxGeometry(0.74, 0.06, 0.06), darken(MOSS, 0.15), [0, 0.68, 0]);
      for (let index = 0; index < b.seg(8, 14); index += 1) {
        const side = index % 2 ? 1 : -1;
        const x = -0.3 + ((index * 3) % 8) * 0.085;
        b.add(new DodecahedronGeometry(0.03, 0), index % 3 ? accent : PALETTE.white, [x, 0.6, side * 0.13]);
      }
      b.add(new BoxGeometry(0.09, 0.22, 0.09), PALETTE.stone, [0.2, 0.68, -0.08]);
      return { at: [-0.2, 0.25, 0.265], radius: 0.045, height: 0.01, color: "#FFE3A0" };
    }
    case "greenhouse": {
      // Victorian glasshouse: stone base, dark teal frame, pale glass, pitched roof, finial.
      b.add(new BoxGeometry(0.78, 0.1, 0.56), PALETTE.stone, [0, 0.05, 0]);
      b.add(new BoxGeometry(0.72, 0.38, 0.5), shape.color, [0, 0.29, 0]);
      for (const x of [-0.36, -0.12, 0.12, 0.36])
        for (const z of [-0.25, 0.25]) b.add(new BoxGeometry(0.025, 0.4, 0.025), accent, [x, 0.3, z]);
      for (const z of [-0.25, 0.25]) b.add(new BoxGeometry(0.74, 0.025, 0.025), accent, [0, 0.48, z]);
      for (const side of [-1, 1]) {
        b.add(
          new BoxGeometry(0.74, 0.02, 0.32),
          lighten(shape.color, 0.25),
          [0, 0.6, side * 0.13],
          [side * 0.75, 0, 0],
        );
        for (const x of [-0.36, -0.12, 0.12, 0.36])
          b.add(new BoxGeometry(0.02, 0.025, 0.32), accent, [x, 0.61, side * 0.13], [side * 0.75, 0, 0]);
      }
      b.add(new BoxGeometry(0.78, 0.03, 0.03), accent, [0, 0.72, 0]);
      b.add(new ConeGeometry(0.03, 0.1, 5), GOLD, [0, 0.79, 0]);
      for (const x of [-0.25, 0, 0.25]) cluster(b, 0.06, x ? PALETTE.leaf : PALETTE.leafDark, [x, 0.14, 0.3]);
      return null;
    }
    case "lily-pond": {
      b.add(new CylinderGeometry(0.44, 0.44, 0.02, round), shape.color, [0, 0.04, 0]);
      const stones = b.seg(10, 15);
      for (let stone = 0; stone < stones; stone += 1) {
        const yaw = (stone / stones) * Math.PI * 2;
        b.add(
          new DodecahedronGeometry(0.07, 0),
          stone % 3 ? PALETTE.stone : MOSS,
          [Math.sin(yaw) * 0.47, 0.04, Math.cos(yaw) * 0.47],
          [0, yaw, 0],
          [1.2, 0.6, 1],
        );
      }
      const pads: [number, number, number][] = [
        [-0.18, 0.1, 0.11],
        [0.14, -0.14, 0.1],
        [0.06, 0.2, 0.08],
        [-0.12, -0.2, 0.07],
        [0.24, 0.08, 0.06],
      ];
      pads.forEach(([x, z, r], index) => {
        b.add(
          new CylinderGeometry(r, r, 0.01, 8, 1, false, 0.2, Math.PI * 1.8),
          index % 2 ? PALETTE.leaf : PALETTE.leafDark,
          [x, 0.056, z],
        );
        if (index < 3)
          b.frame([x, 0.06, z], [0, 0, 0], () => {
            ring(b, 6, { length: 0.04, width: 0.02, color: index === 1 ? PALETTE.white : accent, y: 0, lift: 0.8 });
            b.add(new SphereGeometry(0.012, 4, 3), GOLD_LIGHT, [0, 0.012, 0]);
          });
      });
      return null;
    }
    case "waterfall": {
      // Mossy rocks forming a small cliff, a water sheet, a pool at the foot.
      const rocks: [number, number, number, number][] = [
        [-0.2, 0.18, -0.2, 0.2],
        [0.18, 0.16, -0.22, 0.19],
        [0, 0.42, -0.25, 0.17],
        [-0.24, 0.4, -0.12, 0.12],
        [0.24, 0.38, -0.12, 0.13],
        [0, 0.62, -0.28, 0.12],
      ];
      rocks.forEach(([x, y, z, r], index) => {
        b.add(new DodecahedronGeometry(r, 0), index % 2 ? PALETTE.stoneDark : PALETTE.stone, [x, y, z], [0, index, 0]);
        cluster(b, r * 0.45, accent, [x, y + r * 0.8, z], 0.5);
      });
      b.add(new BoxGeometry(0.16, 0.6, 0.02), lighten(shape.color, 0.3), [0, 0.38, -0.12], [0.12, 0, 0]);
      b.add(new CylinderGeometry(0.3, 0.3, 0.02, round), shape.color, [0, 0.04, 0.12]);
      for (let stone = 0; stone < b.seg(7, 10); stone += 1) {
        const yaw = Math.PI * 0.25 + (stone / (b.seg(7, 10) - 1)) * Math.PI * 1.5;
        b.add(new DodecahedronGeometry(0.06, 0), PALETTE.stoneDark, [
          Math.sin(yaw) * 0.33,
          0.04,
          0.12 + Math.cos(yaw) * 0.33,
        ]);
      }
      for (const x of [-0.06, 0.05])
        b.add(new SphereGeometry(0.03, 5, 4), PALETTE.white, [x, 0.06, 0.02], [0, 0, 0], [1.4, 0.5, 1]);
      return null;
    }
    case "lake": {
      // Deep blue water reflecting stars, a ring of pale stones and reeds.
      b.add(new CylinderGeometry(0.47, 0.47, 0.02, round), shape.color, [0, 0.035, 0]);
      const stones = b.seg(12, 18);
      for (let stone = 0; stone < stones; stone += 1) {
        const yaw = (stone / stones) * Math.PI * 2;
        b.add(
          new DodecahedronGeometry(0.06, 0),
          stone % 2 ? PALETTE.white : PALETTE.stone,
          [Math.sin(yaw) * 0.5, 0.035, Math.cos(yaw) * 0.5],
          [0, yaw, 0],
          [1.2, 0.55, 1],
        );
      }
      for (let star = 0; star < b.seg(7, 12); star += 1) {
        const yaw = star * 2.4;
        const r = 0.08 + ((star * 37) % 30) / 100;
        b.add(
          new OctahedronGeometry(0.018, 0),
          accent,
          [Math.sin(yaw) * r, 0.05, Math.cos(yaw) * r],
          [0, 0, 0],
          [1, 0.3, 1],
        );
      }
      for (const [x, z] of [
        [-0.38, 0.2],
        [-0.34, 0.28],
        [0.36, -0.26],
      ] as const)
        b.add(new CylinderGeometry(0.008, 0.01, 0.28, 4), PALETTE.leafDark, [x, 0.14, z]);
      return { at: [0, 0.048, 0], radius: 0.2, height: 0.004, color: lighten(accent, 0.3) };
    }
    case "well": {
      // Round stone well, wooden posts, small roof with gold trim, flowers at the foot.
      b.add(new CylinderGeometry(0.24, 0.26, 0.3, round, 1, true), shape.color, [0, 0.15, 0]);
      b.add(new TorusGeometry(0.25, 0.035, 4, round), darken(shape.color, 0.1), [0, 0.3, 0], [Math.PI / 2, 0, 0]);
      b.add(new CylinderGeometry(0.21, 0.21, 0.01, round), "#3F6E86", [0, 0.22, 0]);
      for (const x of [-0.22, 0.22]) b.add(new BoxGeometry(0.04, 0.5, 0.04), PALETTE.wood, [x, 0.5, 0]);
      b.add(new CylinderGeometry(0.02, 0.02, 0.48, 5), PALETTE.wood, [0, 0.62, 0], [0, 0, Math.PI / 2]);
      for (const side of [-1, 1])
        b.add(new BoxGeometry(0.58, 0.03, 0.26), "#8A6A55", [0, 0.8, side * 0.1], [side * 0.6, 0, 0]);
      b.add(new BoxGeometry(0.6, 0.03, 0.03), accent, [0, 0.86, 0]);
      b.add(new CylinderGeometry(0.05, 0.04, 0.07, 7), PALETTE.wood, [0.08, 0.45, 0]);
      blossoms(b, b.seg(6, 10), 0.3, 0.05, [accent, "#F4B6C8", PALETTE.white], 0.035);
      return null;
    }
    case "chimes": {
      // A flowering branch on a post, golden tubes hanging from it.
      b.add(new CylinderGeometry(0.025, 0.035, 0.9, 6), PALETTE.wood, [-0.25, 0.45, 0]);
      b.add(new CylinderGeometry(0.018, 0.022, 0.5, 5), PALETTE.wood, [0, 0.86, 0], [0, 0, Math.PI / 2 - 0.1]);
      for (let index = 0; index < 5; index += 1) {
        const x = -0.15 + index * 0.08;
        const length = 0.22 - Math.abs(index - 2) * 0.04;
        b.add(new CylinderGeometry(0.002, 0.002, 0.08, 3), PALETTE.ink, [x, 0.82, 0]);
        b.add(new CylinderGeometry(0.013, 0.013, length, 6), shape.color, [x, 0.78 - length / 2, 0]);
      }
      for (let index = 0; index < 5; index += 1) {
        const x = -0.2 + index * 0.11;
        cluster(b, 0.045, index % 2 ? PALETTE.leaf : PALETTE.leafDark, [x, 0.9, 0.02]);
        b.add(new DodecahedronGeometry(0.024, 0), index % 2 ? accent : PALETTE.white, [x + 0.02, 0.93, 0.05]);
      }
      b.add(new CylinderGeometry(0.08, 0.1, 0.04, 7), PALETTE.stoneDark, [-0.25, 0.02, 0]);
      return null;
    }
    case "stone-path": {
      // Pale flat stones curving across the cell, tiny flowers at the edges.
      for (let index = 0; index < 5; index += 1) {
        const t = index / 4;
        const x = -0.4 + t * 0.8;
        const z = Math.sin(t * Math.PI) * 0.18 - 0.08;
        b.add(
          new CylinderGeometry(0.11 - (index % 2) * 0.02, 0.12, 0.035, 7),
          index % 2 ? shape.color : darken(shape.color, 0.07),
          [x, 0.018, z],
          [0, index, 0],
        );
        for (const side of [-1, 1])
          if ((index + (side > 0 ? 1 : 0)) % 2 === 0)
            b.add(new DodecahedronGeometry(0.022, 0), side > 0 ? accent : PALETTE.white, [
              x + 0.03,
              0.03,
              z + side * 0.17,
            ]);
      }
      return null;
    }
    case "lamp": {
      // Slender lamp post: base, fluted post, ornate glass lantern (glowing).
      b.add(new CylinderGeometry(0.1, 0.12, 0.06, 8), shape.color, [0, 0.03, 0]);
      b.add(new CylinderGeometry(0.025, 0.035, 0.95, 8), shape.color, [0, 0.52, 0]);
      b.add(new TorusGeometry(0.06, 0.01, 4, 10, Math.PI * 1.5), GOLD, [0.06, 0.9, 0]);
      b.add(new CylinderGeometry(0.08, 0.06, 0.03, 6), shape.color, [0, 1.0, 0]);
      for (let side = 0; side < 6; side += 1) {
        const yaw = (side / 6) * Math.PI * 2;
        b.add(new BoxGeometry(0.01, 0.15, 0.01), GOLD, [Math.sin(yaw) * 0.07, 1.09, Math.cos(yaw) * 0.07]);
      }
      b.add(new ConeGeometry(0.1, 0.1, 6), shape.color, [0, 1.21, 0]);
      b.add(new SphereGeometry(0.02, 5, 4), GOLD, [0, 1.27, 0]);
      return { at: [0, 1.09, 0], radius: 0.06, height: 0.14, color: accent };
    }
    default:
      return null;
  }
}

// ---------------------------------------------------------------- Treasures

export function buildTreasure(b: Builder, shape: Extract<ObjectShape, { type: "treasure" }>): Glow | null {
  const accent = shape.accent ?? GOLD;
  switch (shape.model) {
    case "bubble": {
      // A floating iridescent sphere with tiny flowers inside, over a tuft of grass.
      tuft(b, 0.14);
      const y = 0.5;
      glassSphere(b, 0.22, y, shape.color);
      b.add(new TorusGeometry(0.2, 0.006, 3, b.seg(12, 20)), accent, [0, y, 0], [0.5, 0.4, 0]);
      cluster(b, 0.06, PALETTE.leaf, [0, y - 0.1, 0], 0.5);
      blossoms(b, 5, 0.06, y - 0.05, [accent, PALETTE.white, "#E8C35A"], 0.025);
      return { at: [0, y, 0], radius: 0.05, height: 0.05, color: lighten(accent, 0.4) };
    }
    case "book": {
      // An open book on a small stand, flowers rising from its pages.
      b.add(new BoxGeometry(0.1, 0.2, 0.1), PALETTE.wood, [0, 0.1, 0]);
      b.add(new BoxGeometry(0.22, 0.03, 0.18), PALETTE.wood, [0, 0.21, 0]);
      b.frame([0, 0.24, 0], [-0.25, 0, 0], () => {
        for (const side of [-1, 1]) {
          b.add(new BoxGeometry(0.2, 0.012, 0.26), shape.color, [side * 0.1, 0, 0], [0, 0, side * -0.12]);
          b.add(new BoxGeometry(0.18, 0.025, 0.24), "#FBF5E8", [side * 0.09, 0.015, 0], [0, 0, side * -0.18]);
        }
        b.add(new BoxGeometry(0.02, 0.02, 0.26), GOLD, [0, -0.005, 0]);
        for (let index = 0; index < 4; index += 1) {
          const x = -0.06 + index * 0.04;
          const height = 0.08 + (index % 2) * 0.05;
          b.add(new CylinderGeometry(0.004, 0.005, height, 3), PALETTE.stem, [x, 0.03 + height / 2, 0]);
          b.add(new DodecahedronGeometry(0.022, 0), index % 2 ? accent : PALETTE.white, [x, 0.04 + height, 0]);
        }
      });
      return { at: [0, 0.27, 0.01], radius: 0.07, height: 0.008, color: "#FFF0C2" };
    }
    case "mirror": {
      // Standing oval mirror in a golden frame.
      b.frame([0, 0.62, 0], [0, 0, 0], () => {
        b.add(new TorusGeometry(0.2, 0.025, 4, b.seg(14, 22)), shape.color, [0, 0, 0], [0, 0, 0], [1, 1.45, 1]);
        b.add(
          new CylinderGeometry(0.19, 0.19, 0.012, b.seg(14, 22)),
          accent,
          [0, 0, -0.005],
          [Math.PI / 2, 0, 0],
          [1, 1, 1.45],
        );
        b.add(new SphereGeometry(0.035, 5, 4), GOLD_LIGHT, [0, 0.31, 0]);
        b.add(new DodecahedronGeometry(0.03, 0), "#F4B6C8", [0.13, 0.25, 0.01]);
        b.add(new DodecahedronGeometry(0.025, 0), PALETTE.white, [-0.15, -0.22, 0.01]);
      });
      b.add(new CylinderGeometry(0.02, 0.025, 0.36, 6), shape.color, [0, 0.18, -0.02]);
      for (const side of [-1, 1])
        b.add(new BoxGeometry(0.03, 0.03, 0.22), shape.color, [side * 0.1, 0.015, -0.02], [0, side * 0.5, 0]);
      return null;
    }
    case "chest": {
      // Teal and gold chest, lid ajar, glowing pollen inside.
      b.add(new BoxGeometry(0.46, 0.26, 0.3), shape.color, [0, 0.13, 0]);
      for (const x of [-0.17, 0.17]) b.add(new BoxGeometry(0.04, 0.27, 0.31), accent, [x, 0.135, 0]);
      b.frame([0, 0.26, -0.15], [-0.45, 0, 0], () => {
        b.add(
          new CylinderGeometry(0.15, 0.15, 0.46, 10, 1, false, -Math.PI / 2, Math.PI),
          shape.color,
          [0, 0, 0.15],
          [0, 0, Math.PI / 2],
        );
        for (const x of [-0.17, 0.17])
          b.add(
            new CylinderGeometry(0.155, 0.155, 0.04, 10, 1, false, -Math.PI / 2, Math.PI),
            accent,
            [x, 0, 0.15],
            [0, 0, Math.PI / 2],
          );
      });
      b.add(new BoxGeometry(0.06, 0.07, 0.02), accent, [0, 0.2, 0.16]);
      return { at: [0, 0.27, 0], radius: 0.12, height: 0.02, color: "#FFE29A" };
    }
    case "crystal": {
      // A cluster of translucent-looking crystals on a rock.
      b.add(new DodecahedronGeometry(0.16, 0), PALETTE.stoneDark, [0, 0.05, 0], [0, 0.3, 0], [1.3, 0.5, 1.1]);
      const spikes: [number, number, number, number, number][] = [
        [0, 0, 0.5, 0, 0.06],
        [0.08, 0.03, 0.34, 0.35, 0.045],
        [-0.08, 0.02, 0.38, -0.3, 0.05],
        [0.02, -0.08, 0.28, 0.25, 0.04],
        [-0.03, 0.08, 0.24, -0.2, 0.035],
      ];
      spikes.forEach(([x, z, height, lean, radius], index) => {
        b.add(
          new CylinderGeometry(radius, radius, height * 0.7, 6),
          index % 2 ? accent : shape.color,
          [x, 0.08 + height * 0.35, z],
          [lean * 0.5, 0, lean],
        );
        b.add(
          new ConeGeometry(radius, height * 0.3, 6),
          index % 2 ? shape.color : accent,
          [x + Math.sin(-lean) * height * 0.72, 0.08 + height * 0.85, z + Math.sin(lean * 0.5) * height * 0.72],
          [lean * 0.5, 0, lean],
        );
      });
      return null;
    }
    case "wish-stone": {
      // A tall standing stone, moss at the foot and on top, golden runes.
      b.add(new DodecahedronGeometry(0.2, 1), shape.color, [0, 0.3, 0], [0, 0.4, 0], [0.9, 1.6, 0.6]);
      for (const [x, y, z, r] of [
        [-0.12, 0.06, 0.05, 0.07],
        [0.1, 0.05, -0.04, 0.06],
        [0.02, 0.6, 0, 0.07],
      ] as const)
        cluster(b, r, MOSS, [x, y, z], 0.5);
      const runes: [number, number, number][] = [
        [0, 0.42, 0],
        [-0.04, 0.32, 0.6],
        [0.04, 0.23, -0.6],
      ];
      for (const [x, y, rot] of runes) {
        b.add(new BoxGeometry(0.012, 0.08, 0.01), accent, [x, y, 0.125], [0, 0, rot]);
        b.add(new BoxGeometry(0.05, 0.012, 0.01), accent, [x, y + 0.02, 0.125]);
      }
      tuft(b, 0.18);
      return { at: [0, 0.32, 0.12], radius: 0.035, height: 0.006, color: "#FFE29A" };
    }
    case "pouch": {
      // A small linen pouch tied with a ribbon, glowing seeds spilling out.
      b.add(new SphereGeometry(0.12, b.seg(7, 10), 6), shape.color, [0, 0.11, 0], [0, 0, 0], [1, 0.9, 1]);
      b.add(new CylinderGeometry(0.04, 0.06, 0.06, b.seg(7, 10)), shape.color, [0, 0.22, 0]);
      b.add(new ConeGeometry(0.07, 0.08, b.seg(7, 10)), lighten(shape.color, 0.1), [0, 0.28, 0], [Math.PI, 0, 0]);
      b.add(new TorusGeometry(0.045, 0.012, 4, 10), accent, [0, 0.215, 0], [Math.PI / 2, 0, 0]);
      for (const side of [-1, 1])
        b.add(new BoxGeometry(0.015, 0.06, 0.03), accent, [side * 0.04, 0.18, 0.04], [0, 0, side * 0.5]);
      for (const [x, z] of [
        [0.15, 0.08],
        [0.19, 0.02],
        [0.13, 0.14],
      ] as const)
        b.add(new SphereGeometry(0.018, 5, 4), "#FFE29A", [x, 0.02, z], [0, 0, 0], [1, 0.8, 1.3]);
      return null;
    }
    case "orb": {
      // A small golden orb on a cushion.
      b.add(new CylinderGeometry(0.12, 0.13, 0.06, 8), "#F4B6C8", [0, 0.03, 0]);
      for (let tassel = 0; tassel < 4; tassel += 1) {
        const yaw = (tassel / 4) * Math.PI * 2 + Math.PI / 4;
        b.add(new SphereGeometry(0.015, 4, 3), GOLD, [Math.sin(yaw) * 0.13, 0.03, Math.cos(yaw) * 0.13]);
      }
      b.add(new IcosahedronGeometry(0.09, 1), shape.color, [0, 0.15, 0]);
      b.add(new TorusGeometry(0.1, 0.006, 3, 16), accent, [0, 0.15, 0], [Math.PI / 2 - 0.3, 0, 0]);
      return { at: [0, 0.15, 0], radius: 0.05, height: 0.05, color: accent };
    }
    case "flask": {
      // A glass vial with a cork; its light comes from the glowing liquid.
      b.add(new CylinderGeometry(0.1, 0.11, 0.025, 10), GOLD, [0, 0.012, 0]);
      glassSphere(b, 0.1, 0.13, shape.color);
      b.add(new CylinderGeometry(0.03, 0.04, 0.12, 8), shape.color, [0, 0.27, 0]);
      b.add(new CylinderGeometry(0.035, 0.03, 0.05, 8), PALETTE.wood, [0, 0.35, 0]);
      b.add(new TorusGeometry(0.035, 0.006, 3, 10), GOLD, [0, 0.31, 0], [Math.PI / 2, 0, 0]);
      b.add(new SphereGeometry(0.025, 5, 4), "#8A6B4A", [0, 0.1, 0]);
      return { at: [0, 0.11, 0], radius: 0.085, height: 0.12, color: accent };
    }
    case "watering-can": {
      // A small champagne-gold watering can.
      b.add(new CylinderGeometry(0.12, 0.13, 0.2, b.seg(8, 12)), shape.color, [0, 0.1, 0]);
      b.add(new CylinderGeometry(0.1, 0.12, 0.02, b.seg(8, 12)), lighten(shape.color, 0.15), [0, 0.21, 0]);
      b.add(new CylinderGeometry(0.015, 0.025, 0.26, 6), shape.color, [0.18, 0.17, 0], [0, 0, -0.9]);
      b.add(new CylinderGeometry(0.045, 0.02, 0.04, 8), lighten(shape.color, 0.1), [0.29, 0.25, 0], [0, 0, -0.9]);
      b.add(new TorusGeometry(0.09, 0.015, 4, 10, Math.PI), shape.color, [-0.05, 0.22, 0], [0, 0, 0.3]);
      b.add(new CylinderGeometry(0.1, 0.1, 0.01, b.seg(8, 12)), accent, [0, 0.205, 0]);
      return null;
    }
    case "snow-globe": {
      // A golden base, a "glass" globe, a tiny snowy fir and snowflakes inside.
      b.add(new CylinderGeometry(0.14, 0.17, 0.08, b.seg(8, 12)), accent, [0, 0.04, 0]);
      b.add(new CylinderGeometry(0.15, 0.15, 0.02, b.seg(8, 12)), darken(accent, 0.15), [0, 0.09, 0]);
      b.add(
        new SphereGeometry(0.11, 8, 3, 0, Math.PI * 2, 0, Math.PI / 2),
        PALETTE.white,
        [0, 0.1, 0],
        [0, 0, 0],
        [1, 0.4, 1],
      );
      b.add(new ConeGeometry(0.05, 0.12, 6), "#5F8F7A", [0, 0.19, 0]);
      b.add(new ConeGeometry(0.035, 0.05, 6), PALETTE.white, [0, 0.24, 0]);
      for (let flake = 0; flake < 6; flake += 1) {
        const yaw = flake * 1.7;
        b.add(new OctahedronGeometry(0.01, 0), PALETTE.white, [
          Math.sin(yaw) * 0.08,
          0.16 + (flake % 3) * 0.05,
          Math.cos(yaw) * 0.08,
        ]);
      }
      glassSphere(b, 0.15, 0.22, shape.color);
      return null;
    }
    case "star": {
      // A golden five-pointed star on a stem, spring blossoms around the foot.
      b.frame([0, 0.5, 0], [0, 0, 0], () => {
        for (let point = 0; point < 5; point += 1) {
          const angle = (point / 5) * Math.PI * 2;
          b.add(
            new ConeGeometry(0.05, 0.16, 4),
            point % 2 ? shape.color : lighten(shape.color, 0.15),
            [Math.sin(angle) * 0.08, Math.cos(angle) * 0.08, 0],
            [0, 0, -angle],
          );
        }
        b.add(new CylinderGeometry(0.07, 0.07, 0.05, 10), shape.color, [0, 0, 0], [Math.PI / 2, 0, 0]);
      });
      b.add(new CylinderGeometry(0.012, 0.016, 0.42, 5), GOLD, [0, 0.21, 0]);
      tuft(b, 0.16);
      blossoms(b, b.seg(6, 9), 0.13, 0.06, [accent, PALETTE.white, "#B9D88F", "#F4B6C8"], 0.03);
      return { at: [0, 0.5, 0], radius: 0.05, height: 0.04, color: "#FFE9A6" };
    }
  }
}

/** For a generic tree crown: cherry petals, magnolia cups, maple accents. */
export function crownDetails(
  b: Builder,
  form: "cherry" | "magnolia" | "maple",
  shape: Extract<ObjectShape, { type: "tree" }>,
  at: (rng: () => number) => V3,
  rng: () => number,
) {
  const count = b.seg(8, 14);
  for (let index = 0; index < count; index += 1) {
    const point = at(rng);
    if (form === "magnolia") {
      b.add(new ConeGeometry(0.035, 0.07, 5), index % 2 ? shape.crownColor : PALETTE.white, point, [Math.PI, 0, 0]);
    } else if (form === "cherry") {
      b.add(
        new DodecahedronGeometry(0.035, 0),
        index % 2 ? lighten(shape.crownColor, 0.3) : darken(shape.crownColor, 0.08),
        point,
      );
    } else {
      b.add(new OctahedronGeometry(0.04, 0), shape.fruitColor ?? "#E7A3B3", point, [0, rng(), 0], [1, 0.5, 1]);
    }
  }
  if (form === "cherry")
    for (let petal = 0; petal < b.seg(4, 7); petal += 1) {
      const yaw = rng() * Math.PI * 2;
      const r = 0.25 + rng() * 0.25;
      b.add(
        new BoxGeometry(0.04, 0.005, 0.03),
        lighten(shape.crownColor, 0.2),
        [Math.sin(yaw) * r, 0.005, Math.cos(yaw) * r],
        [0, yaw, 0],
      );
    }
}
