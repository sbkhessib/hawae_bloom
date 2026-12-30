import type { PerspectiveCamera } from "three";
import { smooth } from "./garden-land";

/**
 * The camera, outside React: gestures write a goal, the scene follows it with
 * inertia at each frame. Never under the ground, never upside down, never lost
 * outside the garden.
 */
export type CameraMode = "explore" | "aerial" | "build" | "walk";
export type CameraPose = { azimuth: number; polar: number; distance: number; x: number; z: number };

export const CAMERA_MODES: Record<
  CameraMode,
  { pose: Omit<CameraPose, "azimuth">; polar: [number, number]; distance: [number, number] }
> = {
  explore: { pose: { polar: 1.25, distance: 12, x: 0, z: 0 }, polar: [0.35, 1.42], distance: [3.2, 24] },
  aerial: { pose: { polar: 0.5, distance: 25, x: 0, z: 0 }, polar: [0.2, 0.95], distance: [14, 30] },
  build: { pose: { polar: 0.72, distance: 15, x: 0, z: 0 }, polar: [0.25, 1.1], distance: [6, 26] },
  walk: { pose: { polar: 1.44, distance: 3, x: 0.4, z: 6.2 }, polar: [1.2, 1.5], distance: [1.8, 4.5] },
};

export const DEFAULT_AZIMUTH = 0.42;
/** How far she may move from the centre: the edge of the garden. */
const REACH = 6.2;
/** Looks a little above the ground: the sky and the sea belong to the view. */
const LOOK_UP = 1.15;
const clamp = (value: number, [min, max]: readonly [number, number]) => Math.min(max, Math.max(min, value));

export class GardenCamera {
  mode: CameraMode = "explore";
  goal: CameraPose = { azimuth: DEFAULT_AZIMUTH, ...CAMERA_MODES.explore.pose };
  current: CameraPose = { ...this.goal };
  /** Share of the screen hidden by a panel at the bottom: the view slides up to stay visible. */
  private covered = 0;
  private lift = 0;
  private spin = 0;
  private held = false;
  /** Trunks and walls to walk around, given by the scene. */
  obstacles: readonly { x: number; z: number; radius: number }[] = [];
  /** Set by the scene: what is under a point of the screen (-1 to 1). */
  pick: ((x: number, y: number) => void) | null = null;

  private clampGoal() {
    const limits = CAMERA_MODES[this.mode];
    this.goal.polar = clamp(this.goal.polar, limits.polar);
    this.goal.distance = clamp(this.goal.distance, limits.distance);
    this.goal.x = clamp(this.goal.x, [-REACH, REACH]);
    this.goal.z = clamp(this.goal.z, [-REACH, REACH]);
  }

  cover(share: number) {
    this.covered = share;
  }

  hold() {
    this.held = true;
    this.spin = 0;
  }

  release(spin = 0) {
    this.held = false;
    this.spin = clamp(spin, [-4, 4]);
  }

  /** Angles in radians. */
  rotate(azimuth: number, polar = 0) {
    this.goal.azimuth += azimuth;
    this.goal.polar += polar;
    this.clampGoal();
  }

  /** Above 1: closer. */
  zoom(factor: number) {
    this.goal.distance /= factor;
    this.clampGoal();
  }

  /** Movement on the ground, in the direction of the screen. */
  pan(right: number, forward: number) {
    const { azimuth } = this.goal;
    this.goal.x += Math.cos(azimuth) * right - Math.sin(azimuth) * forward;
    this.goal.z += -Math.sin(azimuth) * right - Math.cos(azimuth) * forward;
    this.clampGoal();
  }

  /** World units for one pixel of the screen, at the distance of the garden. */
  unitsPerPixel(height: number, fov = FOV) {
    return (2 * this.goal.distance * Math.tan((fov * Math.PI) / 360)) / Math.max(height, 1);
  }

  setMode(mode: CameraMode) {
    this.mode = mode;
    const { pose } = CAMERA_MODES[mode];
    // The place she was looking at is kept, except for the general view and the walk, which starts at the entrance.
    this.goal = {
      ...this.goal,
      polar: pose.polar,
      distance: pose.distance,
      ...(mode === "aerial" || mode === "walk" ? { x: pose.x, z: pose.z } : {}),
    };
    this.clampGoal();
  }

  recenter() {
    // The shortest way round.
    const turns = Math.round((this.goal.azimuth - DEFAULT_AZIMUTH) / (Math.PI * 2));
    this.spin = 0;
    this.goal = { azimuth: DEFAULT_AZIMUTH + turns * Math.PI * 2, ...CAMERA_MODES[this.mode].pose };
  }

  focus(x: number, z: number) {
    this.goal.x = x;
    this.goal.z = z;
    if (this.mode !== "walk") this.goal.distance = Math.min(this.goal.distance, 7.5);
    this.clampGoal();
  }

  /** A saved position, if it is still valid. */
  restore(saved: unknown) {
    const value = saved as { mode?: CameraMode; pose?: Partial<CameraPose> } | null;
    if (!value?.pose || !value.mode || !(value.mode in CAMERA_MODES)) return;
    const pose = value.pose;
    if (![pose.azimuth, pose.polar, pose.distance, pose.x, pose.z].every((entry) => Number.isFinite(entry))) return;
    // The construction mode is a tool: a visit starts in the garden.
    this.mode = value.mode === "build" ? "explore" : value.mode;
    const { polar, distance } = CAMERA_MODES.explore.pose;
    this.goal = { ...(pose as CameraPose), ...(value.mode === "build" ? { polar, distance } : {}) };
    this.clampGoal();
    this.current = { ...this.goal };
  }

  save() {
    return { mode: this.mode, pose: this.goal };
  }

  /** One frame. Returns the position it gave to the camera. */
  step(
    camera: PerspectiveCamera,
    delta: number,
    heightAt: (x: number, z: number) => number,
    immediate = false,
    size?: { width: number; height: number },
  ) {
    const dt = Math.min(delta, 0.1);
    if (!this.held && Math.abs(this.spin) > 0.001) {
      this.goal.azimuth += this.spin * dt;
      this.spin *= Math.exp(-dt * 3.2);
    }
    // Same feeling at 30 and at 60 frames per second.
    const share = immediate ? 1 : 1 - Math.exp(-dt * (this.held ? 18 : 6));
    for (const key of ["azimuth", "polar", "distance", "x", "z"] as const)
      this.current[key] += (this.goal[key] - this.current[key]) * share;
    const { azimuth, polar, distance, x, z } = this.current;
    const base = Math.max(heightAt(x, z), -0.3) + LOOK_UP * smooth(0.5, 1.1, polar) * smooth(2, 9, distance) + 0.35;
    const flat = Math.sin(polar) * distance;
    let px = x + Math.sin(azimuth) * flat;
    let pz = z + Math.cos(azimuth) * flat;
    if (this.mode === "walk" || distance < 5)
      for (const { x: ox, z: oz, radius } of this.obstacles) {
        // She walks around things, never through them.
        const [dx, dz] = [px - ox, pz - oz];
        const away = Math.hypot(dx, dz);
        const room = radius + 0.75;
        if (away >= room) continue;
        px = ox + (away > 0.01 ? dx / away : Math.sin(azimuth)) * room;
        pz = oz + (away > 0.01 ? dz / away : Math.cos(azimuth)) * room;
      }
    // Above the ground under it, and above the ground it looks across.
    const middle = heightAt((x + px * 2) / 3, (z + pz * 2) / 3);
    const py = Math.max(base + Math.cos(polar) * distance, heightAt(px, pz) + 0.55, middle + 0.5, 0.35);
    camera.position.set(px, py, pz);
    camera.lookAt(x, base, z);
    this.lift += (this.covered - this.lift) * share;
    if (size && this.lift > 0.002)
      camera.setViewOffset(size.width, size.height, 0, (this.lift * size.height) / 2, size.width, size.height);
    else if (camera.view?.enabled) camera.clearViewOffset();
    return { x: px, y: py, z: pz };
  }
}

export const FOV = 48;
