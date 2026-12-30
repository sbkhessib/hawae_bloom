import { useMemo, useRef } from "react";
import { Platform, StyleSheet, View, type GestureResponderEvent, type ViewProps, type ViewStyle } from "react-native";
import { tGarden as t } from "@/src/i18n/texts/garden";
import type { GardenCamera } from "./garden-camera";

/**
 * The fingers on the garden. One finger turns (or slides the ground while
 * decorating), two fingers move, zoom, turn and never select anything. Only a
 * short touch that did not move is a choice.
 */
type Point = { x: number; y: number };
const TAP_MOVE = 9;
const TAP_TIME = 420;

export type Touches = { count: number; centre: Point; spread: number; angle: number };

export function readTouches(points: readonly Point[]): Touches {
  const [a, b] = points;
  if (!a) return { count: 0, centre: { x: 0, y: 0 }, spread: 0, angle: 0 };
  if (!b) return { count: 1, centre: a, spread: 0, angle: 0 };
  return {
    count: 2,
    centre: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
    spread: Math.hypot(b.x - a.x, b.y - a.y),
    angle: Math.atan2(b.y - a.y, b.x - a.x),
  };
}

/** Moves the camera from one state of the fingers to the next. */
export function applyTouches(camera: GardenCamera, from: Touches, to: Touches, height: number) {
  const [dx, dy] = [to.centre.x - from.centre.x, to.centre.y - from.centre.y];
  const units = camera.unitsPerPixel(height);
  if (to.count === 2) {
    // The ground stays under the fingers.
    camera.pan(-dx * units, dy * units * 1.3);
    if (from.spread > 10 && to.spread > 10) camera.zoom(to.spread / from.spread);
    const turn = Math.atan2(Math.sin(to.angle - from.angle), Math.cos(to.angle - from.angle));
    camera.rotate(turn);
  } else if (camera.mode === "build") camera.pan(-dx * units, dy * units * 1.3);
  else if (camera.mode === "walk") {
    camera.rotate(-dx * 0.0055);
    camera.pan(0, dy * units * 2.2);
  } else camera.rotate(-dx * 0.0062, -dy * 0.0046);
}

/** Web only: two fingers zoom the garden, not the page. */
const NO_PAGE_ZOOM = (Platform.OS === "web" ? { touchAction: "none" } : null) as ViewStyle | null;

export function GardenGestures({ camera, onSettle }: { camera: GardenCamera; onSettle: () => void }) {
  const size = useRef({ width: 1, height: 1 });
  const touch = useRef({ last: readTouches([]), start: { x: 0, y: 0 }, at: 0, moved: false, spin: 0, time: 0 });
  const handlers = useMemo<ViewProps>(() => {
    const points = (event: GestureResponderEvent) =>
      event.nativeEvent.touches.map(({ pageX, pageY }) => ({ x: pageX, y: pageY }));
    const end = (event: GestureResponderEvent, cancelled: boolean) => {
      const state = touch.current;
      const still = Date.now() - state.time > 80;
      camera.release(still || camera.mode === "build" ? 0 : state.spin);
      if (!cancelled && !state.moved && Date.now() - state.at < TAP_TIME) {
        const { locationX, locationY } = event.nativeEvent;
        camera.pick?.((locationX / size.current.width) * 2 - 1, 1 - (locationY / size.current.height) * 2);
      }
      onSettle();
    };
    return {
      onLayout: ({ nativeEvent }) => {
        size.current = nativeEvent.layout;
      },
      onStartShouldSetResponder: () => true,
      onMoveShouldSetResponder: () => true,
      onResponderTerminationRequest: () => false,
      onResponderGrant: (event) => {
        const last = readTouches(points(event));
        touch.current = { last, start: last.centre, at: Date.now(), moved: last.count > 1, spin: 0, time: Date.now() };
        camera.hold();
      },
      onResponderMove: (event) => {
        const state = touch.current;
        const next = readTouches(points(event));
        // A finger more or less: a new start, never a jump.
        if (next.count !== state.last.count) {
          state.last = next;
          state.moved = true;
          state.spin = 0;
          return;
        }
        if (!state.moved && Math.hypot(next.centre.x - state.start.x, next.centre.y - state.start.y) < TAP_MOVE) return;
        if (!state.moved) {
          // Starts from here, without the few pixels of hesitation.
          state.moved = true;
          state.last = next;
          return;
        }
        const now = Date.now();
        const elapsed = Math.max(now - state.time, 8) / 1000;
        const speed = (-(next.centre.x - state.last.centre.x) * 0.0062) / elapsed;
        state.spin = next.count === 1 ? state.spin * 0.6 + speed * 0.4 : 0;
        state.time = now;
        applyTouches(camera, state.last, next, size.current.height);
        state.last = next;
      },
      onResponderRelease: (event) => end(event, false),
      onResponderTerminate: (event) => end(event, true),
      accessible: true,
      accessibilityRole: "adjustable",
      accessibilityLabel: t("sceneLabel"),
      accessibilityActions: [
        { name: "increment", label: t("zoomIn") },
        { name: "decrement", label: t("zoomOut") },
        { name: "left", label: t("rotateLeft") },
        { name: "right", label: t("rotateRight") },
      ],
      onAccessibilityAction: ({ nativeEvent }) => {
        if (nativeEvent.actionName === "increment") camera.zoom(1.25);
        if (nativeEvent.actionName === "decrement") camera.zoom(0.8);
        if (nativeEvent.actionName === "left") camera.rotate(-Math.PI / 4);
        if (nativeEvent.actionName === "right") camera.rotate(Math.PI / 4);
        onSettle();
      },
    };
  }, [camera, onSettle]);
  // Mouse wheel and trackpad, on the web only.
  const wheel = {
    onWheel: (event: { deltaY: number }) => {
      camera.zoom(Math.exp(-event.deltaY * 0.0012));
      onSettle();
    },
  } as ViewProps;
  return <View style={[StyleSheet.absoluteFill, NO_PAGE_ZOOM]} {...handlers} {...wheel} />;
}
