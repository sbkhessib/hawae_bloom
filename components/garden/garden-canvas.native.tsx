import { Canvas } from "@react-three/fiber/native";
import { FOV } from "./garden-camera";
import { QUALITY } from "./garden-quality";
import { GardenSceneContent, type SceneProps } from "./garden-scene";

/** Native canvas (expo-gl). Requires a development build (not Expo Go limitations-free). */
export function GardenCanvas(props: SceneProps) {
  const profile = QUALITY[props.quality];
  return (
    <Canvas
      camera={{ fov: FOV, near: 0.2, far: 320, position: [5, 7, 11] }}
      frameloop={!props.active ? "never" : profile.cap ? "demand" : "always"}
      gl={{ antialias: profile.antialias }}
      style={{ flex: 1 }}
    >
      <GardenSceneContent {...props} />
    </Canvas>
  );
}

export function isThreeDSupported(): boolean {
  return true;
}
