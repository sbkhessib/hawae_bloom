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

let supported: boolean | null = null;

/** Tried once: a browser allows only a few 3D contexts, and closes the oldest ones. */
export function isThreeDSupported(): boolean {
  if (typeof document === "undefined") return false;
  if (supported !== null) return supported;
  try {
    const context = document.createElement("canvas").getContext("webgl2");
    supported = Boolean(context);
    context?.getExtension("WEBGL_lose_context")?.loseContext();
  } catch {
    supported = false;
  }
  return supported;
}
