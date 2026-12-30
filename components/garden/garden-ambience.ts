/**
 * Ambience of the garden, following the patient's real time of day unless she
 * keeps one she likes. Pure data, so it can be tested and shared by the web and
 * native canvases. The night stays readable: moonlight, never black.
 */
export const PHASES = ["dawn", "morning", "day", "sunset", "dusk", "night"] as const;
export type AmbiencePhase = (typeof PHASES)[number];

export type Ambience = {
  phase: AmbiencePhase;
  /** Sky, from the top to the horizon. */
  sky: [string, string, string];
  /** Haze: the colour of the horizon. */
  fog: { color: string; near: number; far: number };
  ambient: { color: string; intensity: number };
  /** Sun, or moon at night. */
  sun: { color: string; intensity: number; position: [number, number, number]; disc: string };
  hemisphere: { sky: string; ground: string; intensity: number };
  /** Weak light from the other side, so that shaded faces keep their colour. */
  fill: { color: string; intensity: number };
  /** Shadows on the ground. */
  shadow: { color: string; opacity: number };
  clouds: { color: string; opacity: number };
  /** 0 to 1. */
  stars: number;
  water: { shallow: string; deep: string };
  mountains: string;
  /** Floating lights: pollen in the morning, fireflies in the evening. */
  motes: { count: number; color: string; size: number } | null;
  /** Soft halo around rare objects and lanterns. */
  halo: { color: string; opacity: number } | null;
  /** Multiplier for lantern glow. */
  glow: number;
  /** Flowers lit from inside, 0 to 1. */
  bloom: number;
};

export function ambiencePhase(date: Date): AmbiencePhase {
  const hour = date.getHours() + date.getMinutes() / 60;
  if (hour >= 5.5 && hour < 7.5) return "dawn";
  if (hour >= 7.5 && hour < 11) return "morning";
  if (hour >= 11 && hour < 17) return "day";
  if (hour >= 17 && hour < 18.75) return "sunset";
  if (hour >= 18.75 && hour < 20.5) return "dusk";
  return "night";
}

export const AMBIENCES: Record<AmbiencePhase, Ambience> = {
  dawn: {
    phase: "dawn",
    sky: ["#9FB9D9", "#F3C9CF", "#FBE3CF"],
    fog: { color: "#F6DCD3", near: 16, far: 92 },
    ambient: { color: "#FFF1F4", intensity: 0.4 },
    sun: { color: "#FFC9AE", intensity: 2.2, position: [-4.5, 6, -9], disc: "#FFF0DC" },
    hemisphere: { sky: "#FBE4EC", ground: "#9DBA9A", intensity: 1.05 },
    fill: { color: "#D9D2F2", intensity: 0.75 },
    shadow: { color: "#6A5676", opacity: 0.34 },
    clouds: { color: "#FFE9E2", opacity: 0.75 },
    stars: 0.12,
    water: { shallow: "#C9D9D2", deep: "#7FA3B8" },
    mountains: "#B9A9BF",
    motes: { count: 18, color: "#FFFFFF", size: 0.13 },
    halo: null,
    glow: 0.7,
    bloom: 0,
  },
  morning: {
    phase: "morning",
    sky: ["#86BEDF", "#C5E2EB", "#F3EFDF"],
    fog: { color: "#E3ECE4", near: 20, far: 110 },
    ambient: { color: "#FFFAF0", intensity: 0.35 },
    sun: { color: "#FFE9C6", intensity: 2.6, position: [-7, 9, 5], disc: "#FFF8E4" },
    hemisphere: { sky: "#F2F6F3", ground: "#8DB287", intensity: 1.05 },
    fill: { color: "#CFE3F5", intensity: 0.55 },
    shadow: { color: "#33564F", opacity: 0.36 },
    clouds: { color: "#FFFFFF", opacity: 0.85 },
    stars: 0,
    water: { shallow: "#A9DDD0", deep: "#4E9DAE" },
    mountains: "#9DB4C0",
    motes: { count: 12, color: "#FFF6D8", size: 0.09 },
    halo: null,
    glow: 0.4,
    bloom: 0,
  },
  day: {
    phase: "day",
    sky: ["#6FB2DD", "#B4DAEA", "#EAF1EA"],
    fog: { color: "#DCEAE8", near: 22, far: 120 },
    ambient: { color: "#FFF8F0", intensity: 0.32 },
    sun: { color: "#FFF1DC", intensity: 2.6, position: [6, 12, 4], disc: "#FFFBEF" },
    hemisphere: { sky: "#F4F6F3", ground: "#7FA88A", intensity: 1.0 },
    fill: { color: "#CFE3F5", intensity: 0.55 },
    shadow: { color: "#23453F", opacity: 0.38 },
    clouds: { color: "#FFFFFF", opacity: 0.8 },
    stars: 0,
    water: { shallow: "#9ADBD0", deep: "#3E93A8" },
    mountains: "#93AEBC",
    motes: null,
    halo: null,
    glow: 0.4,
    bloom: 0,
  },
  sunset: {
    phase: "sunset",
    sky: ["#8E8FC2", "#F0A98F", "#FBD59B"],
    fog: { color: "#F3C49E", near: 18, far: 96 },
    ambient: { color: "#FFE2C4", intensity: 0.34 },
    sun: { color: "#FFB67C", intensity: 2.6, position: [-6, 5.4, -9], disc: "#FFE9BC" },
    hemisphere: { sky: "#F9CDB0", ground: "#8C9A78", intensity: 1.0 },
    fill: { color: "#C3AEE4", intensity: 0.8 },
    shadow: { color: "#5A3B52", opacity: 0.4 },
    clouds: { color: "#FFC8A8", opacity: 0.9 },
    stars: 0.05,
    water: { shallow: "#E9C3A4", deep: "#7E7FA6" },
    mountains: "#A98AA6",
    motes: { count: 20, color: "#FFE58A", size: 0.13 },
    halo: { color: "#FFE3A3", opacity: 0.45 },
    glow: 1.2,
    bloom: 0.12,
  },
  dusk: {
    phase: "dusk",
    sky: ["#3E4C86", "#8D7DB4", "#E3A9A8"],
    fog: { color: "#A893BC", near: 16, far: 88 },
    ambient: { color: "#D9CDF2", intensity: 0.5 },
    sun: { color: "#E7B6D0", intensity: 1.7, position: [-6, 6, -9], disc: "#FFE6DA" },
    hemisphere: { sky: "#B3A3DA", ground: "#5F7470", intensity: 1.15 },
    fill: { color: "#8E9BE0", intensity: 0.7 },
    shadow: { color: "#33305A", opacity: 0.42 },
    clouds: { color: "#D9A8C0", opacity: 0.65 },
    stars: 0.5,
    water: { shallow: "#A9A3CC", deep: "#4C5A92" },
    mountains: "#6D6799",
    motes: { count: 34, color: "#FFE58A", size: 0.16 },
    halo: { color: "#FFE3A3", opacity: 0.65 },
    glow: 1.7,
    bloom: 0.3,
  },
  night: {
    phase: "night",
    sky: ["#101C40", "#24376A", "#4A6396"],
    fog: { color: "#33487A", near: 18, far: 92 },
    ambient: { color: "#A9BCEB", intensity: 0.72 },
    sun: { color: "#C9D8FF", intensity: 1.9, position: [-4.2, 9, -9], disc: "#F4F6FF" },
    hemisphere: { sky: "#6E89C9", ground: "#31465A", intensity: 1.35 },
    fill: { color: "#7F97DC", intensity: 0.75 },
    shadow: { color: "#0E1838", opacity: 0.46 },
    clouds: { color: "#5B74AE", opacity: 0.45 },
    stars: 1,
    water: { shallow: "#5C82B4", deep: "#1D3468" },
    mountains: "#2B3E70",
    motes: { count: 44, color: "#E9F5A0", size: 0.17 },
    halo: { color: "#FFDFA0", opacity: 0.85 },
    glow: 2.4,
    bloom: 0.55,
  },
};

export function ambienceAt(date: Date): Ambience {
  return AMBIENCES[ambiencePhase(date)];
}
