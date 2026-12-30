import { AMBIENCES, ambiencePhase, PHASES } from "../garden-ambience";

const at = (hours: number, minutes = 0) => new Date(2026, 11, 19, hours, minutes);
const light = (hex: string) =>
  [1, 3, 5].reduce((sum, index) => sum + parseInt(hex.slice(index, index + 2), 16), 0) / 765;

describe("garden ambience", () => {
  it.each([
    [at(5, 0), "night"],
    [at(5, 30), "dawn"],
    [at(7, 30), "morning"],
    [at(11), "day"],
    [at(16, 59), "day"],
    [at(17), "sunset"],
    [at(18, 45), "dusk"],
    [at(20, 29), "dusk"],
    [at(20, 30), "night"],
    [at(0, 0), "night"],
  ])("%s → %s", (date, phase) => {
    expect(ambiencePhase(date)).toBe(phase);
  });

  it("describes the six moments of the day, each with its own sky", () => {
    expect(PHASES.map((phase) => AMBIENCES[phase].phase)).toEqual([...PHASES]);
    expect(new Set(PHASES.map((phase) => AMBIENCES[phase].sky.join())).size).toBe(6);
  });

  it("lights the lanterns in the evening and never makes the night unreadable", () => {
    expect(AMBIENCES.day.motes).toBeNull();
    expect(AMBIENCES.dusk.halo).not.toBeNull();
    expect(AMBIENCES.night.glow).toBeGreaterThan(AMBIENCES.day.glow);
    // Light received by the ground at night, compared with the day.
    const received = ({ ambient, sun, hemisphere }: (typeof AMBIENCES)["day"]) =>
      ambient.intensity * light(ambient.color) +
      sun.intensity * light(sun.color) * 0.7 +
      hemisphere.intensity * light(hemisphere.sky);
    expect(received(AMBIENCES.night) / received(AMBIENCES.day)).toBeGreaterThan(0.6);
  });
});
