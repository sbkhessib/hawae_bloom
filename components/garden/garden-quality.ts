/**
 * Three levels of detail. "auto" starts in the middle and moves by itself from
 * the measured frame time, so that an older phone stays fluid.
 */
export type Quality = "low" | "medium" | "high";
export type QualityChoice = Quality | "auto";

export type QualityProfile = {
  /** Spacing of the relief, in world units. */
  step: number;
  grass: number;
  /** Trees, bushes and rocks of the landscape (share of the full scenery). */
  scenery: number;
  /** Shapes cast on the ground; otherwise only the soft spot under each object. */
  shadows: boolean;
  /** Distance under which objects keep their full detail; 0: always simple. */
  near: number;
  life: boolean;
  /** Largest pixel ratio (web; the phone view has its own). */
  dpr: number;
  antialias: boolean;
  /** Frames per second when capped, to spare the battery. */
  cap: number | null;
};

export const QUALITY: Record<Quality, QualityProfile> = {
  low: {
    step: 0.5,
    grass: 500,
    scenery: 0.45,
    shadows: false,
    near: 0,
    life: false,
    dpr: 1,
    antialias: false,
    cap: 30,
  },
  medium: {
    step: 0.33,
    grass: 2600,
    scenery: 0.8,
    shadows: true,
    near: 9,
    life: true,
    dpr: 1.5,
    antialias: true,
    cap: null,
  },
  high: {
    step: 0.22,
    grass: 5600,
    scenery: 1,
    shadows: true,
    near: 15,
    life: true,
    dpr: 2,
    antialias: true,
    cap: null,
  },
};

const ORDER: Quality[] = ["low", "medium", "high"];

/** Next level from the average frame time: goes down fast, goes up only with a wide margin. */
export function nextQuality(current: Quality, frameMs: number): Quality {
  const index = ORDER.indexOf(current);
  // The highest level is kept only if it stays really fluid.
  if (frameMs > (current === "high" ? 24 : 36) && index > 0) return ORDER[index - 1]!;
  if (frameMs < 17.5 && index < ORDER.length - 1) return ORDER[index + 1]!;
  return current;
}
