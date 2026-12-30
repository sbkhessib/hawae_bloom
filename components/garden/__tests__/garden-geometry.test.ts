import { Vector3 } from "three";
import { ALL_GARDEN_OBJECTS, GARDEN_OBJECTS } from "@/shared/catalog";
import { gardenGeometry } from "../garden-geometry";
import { contactGeometry, shadowProjection } from "../garden-shadows";

describe("garden geometry", () => {
  // Retired objects too: gardens that own them still draw them.
  it.each(ALL_GARDEN_OBJECTS.map((object) => [object.slug, object] as const))(
    "%s bakes into one coloured geometry, light enough for phones",
    (_, object) => {
      for (const detail of [6, 12]) {
        for (const growth of [0.45, 1]) {
          const { geometry } = gardenGeometry(object.shape, growth, detail);
          const positions = geometry.getAttribute("position");
          expect(positions.count).toBeGreaterThan(0);
          expect(geometry.getAttribute("color").count).toBe(positions.count);
          expect(Number.isFinite(geometry.boundingSphere?.radius)).toBe(true);
          expect([...(positions.array as Float32Array)].every(Number.isFinite)).toBe(true);
          // Triangle budget per object: far away, it stays well under the full-detail one.
          expect(positions.count / 3).toBeLessThan(detail === 6 ? 2500 : 5000);
        }
      }
    },
  );

  it("shares the geometry of identical objects", () => {
    const shape = GARDEN_OBJECTS[0].shape;
    expect(gardenGeometry(shape, 1, 12).geometry).toBe(gardenGeometry(shape, 1, 12).geometry);
  });

  it("gives lanterns a glow and keeps displayed objects within about one cell", () => {
    const lantern = GARDEN_OBJECTS.find(
      (object) => object.shape.type === "structure" && object.shape.model === "lantern",
    );
    expect(gardenGeometry(lantern!.shape, 1, 12).glow).not.toBeNull();
    for (const object of ALL_GARDEN_OBJECTS) {
      // The same scale near and far, so that nothing changes size when she comes closer.
      const { fit } = gardenGeometry(object.shape, 1, 6);
      expect(fit).toBeLessThanOrEqual(2);
      for (const detail of [6, 12]) {
        const { geometry } = gardenGeometry(object.shape, 1, detail);
        geometry.computeBoundingBox();
        const box = geometry.boundingBox!;
        expect(Math.max(box.max.x - box.min.x, box.max.z - box.min.z) * fit).toBeLessThan(1.75);
      }
    }
  });

  it("casts shadows on the ground, away from the sun and never too long", () => {
    const tip = new Vector3(0, 1, 0).applyMatrix4(shadowProjection([10, 5, 0]));
    expect(tip.y).toBeCloseTo(0.012);
    expect(tip.x).toBeCloseTo(-0.75);
    const spots = contactGeometry([{ x: 2, y: 0.3, z: 3, radius: 0.4 }], { color: "#23453F", opacity: 0.4 });
    spots.computeBoundingBox();
    expect(spots.boundingBox!.min.y).toBeCloseTo(0.312);
    expect(spots.boundingBox!.max.x).toBeCloseTo(2.4, 1);
  });
});
