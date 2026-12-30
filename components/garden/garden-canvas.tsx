import { Canvas } from "@react-three/fiber";
import { FOV } from "./garden-camera";
import { QUALITY } from "./garden-quality";
import { GardenSceneContent, type SceneProps } from "./garden-scene";

/** Web canvas (WebGL). The native version lives in garden-canvas.native.tsx. */
export function GardenCanvas(props: SceneProps) {
  const profile = QUALITY[props.quality];
  return (
    <Canvas
      camera={{ fov: FOV, near: 0.2, far: 320, position: [5, 7, 11] }}
      frameloop={!props.active ? "never" : profile.cap ? "demand" : "always"}
      dpr={[1, profile.dpr]}
      gl={{ stencil: true, antialias: true, powerPreference: "default" }}
      style={{ width: "100%", height: "100%" }}
    >
      <GardenSceneContent {...props} />
    </Canvas>
  );
}

export function isThreeDSupported(): boolean {
  if (typeof document === "undefined") return false;
  try {
    const canvas = document.createElement("canvas");
    return Boolean(canvas.getContext("webgl2"));
  } catch {
    return false;
  }
}
