import { DEFAULT_SETTINGS, readSettings } from "@/src/lib/garden-settings";

it("is silent and automatic until she chooses", () => {
  expect(DEFAULT_SETTINGS).toMatchObject({
    nature: false,
    music: false,
    effects: false,
    quality: "auto",
    phase: "auto",
  });
});

it("keeps the choices of the previous version", () => {
  expect(readSettings('{"mode":"2d","economy":true}')).toEqual({ mode: "2d", quality: "low" });
  expect(readSettings('{"mode":"3d","economy":false}')).toEqual({ mode: "3d" });
});

it("ignores what it does not know", () => {
  expect(readSettings(null)).toEqual({});
  expect(readSettings("{broken")).toEqual({});
  expect(readSettings("null")).toEqual({});
  expect(readSettings('{"quality":"ultra","phase":"noon","music":"yes","phase2":1}')).toEqual({});
  expect(readSettings('{"quality":"high","phase":"night","music":true}')).toEqual({
    quality: "high",
    phase: "night",
    music: true,
  });
});
