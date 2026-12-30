import { setAudioModeAsync, useAudioPlayer, type AudioPlayer } from "expo-audio";
import { useCallback, useEffect } from "react";
import type { GardenSettings } from "./garden-settings";

/** Composed for Hawae Bloom by scripts/build-garden-sounds.cjs: no third-party recording. */
const DAY = require("../../assets/sounds/day.m4a");
const NIGHT = require("../../assets/sounds/night.m4a");
const MUSIC = require("../../assets/sounds/music.m4a");
const PLACE = require("../../assets/sounds/place.m4a");
const REWARD = require("../../assets/sounds/reward.m4a");

/** A sound must never stop the garden: a refused or missing one stays silent. */
function quietly(action: () => unknown) {
  try {
    const result = action();
    if (result instanceof Promise) result.catch(() => undefined);
  } catch {
    // Nothing to do.
  }
}

function useLoop(player: AudioPlayer, playing: boolean, volume: number) {
  useEffect(() => {
    quietly(() => {
      player.loop = true;
      player.volume = volume;
      if (playing) player.play();
      else player.pause();
    });
  }, [player, playing, volume]);
}

export function useGardenSound(settings: GardenSettings, { active, night }: { active: boolean; night: boolean }) {
  const [day, dark, music, place, reward] = [
    useAudioPlayer(settings.nature ? DAY : null),
    useAudioPlayer(settings.nature ? NIGHT : null),
    useAudioPlayer(settings.music ? MUSIC : null),
    useAudioPlayer(settings.effects ? PLACE : null),
    useAudioPlayer(settings.effects ? REWARD : null),
  ];
  const wanted = settings.nature || settings.music || settings.effects;
  useEffect(() => {
    // Her own music continues, and the silent switch of the phone is respected.
    if (wanted)
      quietly(() =>
        setAudioModeAsync({
          playsInSilentMode: false,
          interruptionMode: "mixWithOthers",
          shouldPlayInBackground: false,
        }),
      );
  }, [wanted]);
  useLoop(day, settings.nature && active && !night, 0.5);
  useLoop(dark, settings.nature && active && night, 0.4);
  useLoop(music, settings.music && active, 0.35);
  return useCallback(
    (sound: "place" | "reward") => {
      if (!settings.effects) return;
      const player = sound === "place" ? place : reward;
      quietly(() => player.seekTo(0));
      quietly(() => player.play());
    },
    [settings.effects, place, reward],
  );
}
