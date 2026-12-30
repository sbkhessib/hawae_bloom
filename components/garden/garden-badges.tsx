/* eslint-disable react/no-unknown-property -- three.js props (position, args, attach…) are valid on react-three-fiber elements. */
import { BoxGeometry, MeshStandardMaterial, OctahedronGeometry, TorusGeometry } from "three";
import type { Advantage } from "@/src/lib/gifts";

// Shared by every mark: one small geometry and one material each, whatever the number of objects.
const GOLD = new MeshStandardMaterial({
  color: "#C9A84C",
  emissive: "#C9A84C",
  emissiveIntensity: 0.45,
  roughness: 0.4,
});
const STAR = new OctahedronGeometry(0.11, 0);
const GIFT = new BoxGeometry(0.17, 0.17, 0.17);
const HALO = new TorusGeometry(1, 0.035, 6, 36);

/** Small golden mark on an object that has something for her. Still, and never clickable by itself. */
export function GardenBadge({ kind, top, radius }: { kind: Advantage["badge"]; top: number; radius: number }) {
  if (kind === "halo")
    return (
      <mesh
        geometry={HALO}
        material={GOLD}
        position={[0, 0.06, 0]}
        rotation={[Math.PI / 2, 0, 0]}
        scale={radius}
        raycast={() => null}
      />
    );
  return (
    <mesh
      geometry={kind === "gift" ? GIFT : STAR}
      material={GOLD}
      position={[0, top + 0.24, 0]}
      rotation={kind === "gift" ? [0, Math.PI / 5, 0] : [0, 0, 0]}
      scale={kind === "gift" ? 1 : [0.75, 1.25, 0.75]}
      raycast={() => null}
    />
  );
}
