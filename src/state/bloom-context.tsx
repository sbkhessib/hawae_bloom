import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { tCommon } from "@/src/i18n/texts/common";
import { AppState } from "react-native";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import type { GardenOperation, GardenState } from "@/shared/garden/engine";
import type { CompletionProof } from "@/shared/missions/engine";
import type { CollectionProgress, RewardOutcome } from "@/shared/rewards/engine";
import type { AgeRange, LifeStage, Mission, MissionCategory, MissionState, SensitiveTopic } from "@/shared/types";
import { PRIVACY_POLICY_VERSION } from "@/src/data/privacy-policy";
import {
  api,
  ApiError,
  hasServerSession,
  isApiConfigured,
  linkServerAccount,
  OfflineError,
  onSessionChange,
  signOutServer,
} from "@/src/lib/api-client";
import { giftsPath, type Advantages } from "@/src/lib/gifts";
import { flushGardenQueue, inventoryFromRecord, inventoryToRecord, replayOperations } from "@/src/lib/garden-sync";
import { getHealthValue, removeHealthValue, setHealthValue } from "@/src/lib/health-store";
import { useAuth } from "@/src/state/auth-context";

/**
 * Bloom (Secret Garden) state: server-backed, offline-first. The garden never
 * blocks health features: every screen keeps working when the API is
 * unreachable or not configured.
 */
export type GardenSnapshot = {
  garden: GardenState;
  inventory: Record<string, number>;
  collections: CollectionProgress[];
  completedMissions: number;
};

export type PublicMission = Omit<Mission, "completion"> & {
  completion:
    | { type: "read"; minSeconds: number }
    | { type: "self_report"; prompt: string }
    | { type: "quiz"; minCorrect: number; questions: { id: string; question: string; choices: string[] }[] };
};

export type MissionView = {
  id: string;
  kind: "daily" | "extra";
  state: MissionState;
  offeredOn: string;
  mission: PublicMission;
  content: { slug: string; version: number; title: string; status: string; reviewDueAt: string } | null;
  /** Points it earns; absent while the points are switched off. */
  points?: number;
};

export type GrantedReward = {
  idempotencyKey: string;
  outcome: RewardOutcome;
  alreadyGranted: boolean;
  createdAt: string;
  /** Points earned with it (0 or absent when the points are switched off). */
  points?: number;
  /** Objects unlocked by this mission, on top of the one drawn. */
  unlocked?: { campaignId: string; objectSlug: string; points: number; hasOffer: boolean }[];
};

export type BloomProfile = {
  ageRange: AgeRange | null;
  lifeStages: LifeStage[];
  optOutTopics: SensitiveTopic[];
  preferredCategories: MissionCategory[];
  completedSections: string[];
  personalisationConsent: boolean;
};

export type BloomStatus = "unavailable" | "not_linked" | "loading" | "ready" | "offline";

type Cache = {
  snapshot: GardenSnapshot | null;
  today: MissionView | null;
  todayReason?: string;
  profile: BloomProfile | null;
  lastReward: GrantedReward | null;
  /** Advantages of the objects, kept with the garden so that they can be read offline. */
  advantages: Advantages | null;
  queue: GardenOperation[];
  queueBaseVersion: number | null;
};

const CACHE_KEY = "hawae-bloom-cache-v1";
const EMPTY: Cache = {
  snapshot: null,
  today: null,
  profile: null,
  lastReward: null,
  advantages: null,
  queue: [],
  queueBaseVersion: null,
};

type BloomContextValue = Cache & {
  status: BloomStatus;
  syncMessage: string | null;
  refresh: () => Promise<void>;
  refreshAdvantages: () => Promise<void>;
  link: (password: string) => Promise<void>;
  missionAction: (id: string, event: "accept" | "start" | "skip" | "postpone") => Promise<MissionView | null>;
  completeMission: (id: string, proof: CompletionProof) => Promise<GrantedReward>;
  drawExtraMission: () => Promise<MissionView | null>;
  applyGarden: (operations: GardenOperation[]) => Promise<void>;
  completeProfileSection: (
    section: "account" | "preferences" | "cycle" | "wellness" | "health_optional" | "profile_complete",
  ) => Promise<GrantedReward | null>;
  saveProfile: (
    patch: Partial<Pick<BloomProfile, "ageRange" | "lifeStages" | "optOutTopics" | "preferredCategories">>,
  ) => Promise<void>;
  setPersonalisation: (granted: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  clearLocal: () => Promise<void>;
  track: (
    name:
      | "app_open"
      | "garden_view"
      | "garden_interaction"
      | "collection_view"
      | "academy_view"
      | "garden_load_ms"
      | "garden_fallback_2d",
    value?: number,
  ) => void;
};

const BloomContext = createContext<BloomContextValue | null>(null);

type ServerProfile = {
  age_range?: AgeRange | null;
  life_stages?: LifeStage[];
  opt_out_topics?: SensitiveTopic[];
  preferred_categories?: MissionCategory[];
  completed_sections?: string[];
  personalisationConsent: boolean;
};

function toProfile(row: ServerProfile): BloomProfile {
  return {
    ageRange: row.age_range ?? null,
    lifeStages: row.life_stages ?? [],
    optOutTopics: row.opt_out_topics ?? [],
    preferredCategories: row.preferred_categories ?? [],
    completedSections: row.completed_sections ?? [],
    personalisationConsent: row.personalisationConsent,
  };
}

export function BloomProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [cache, setCache] = useState<Cache>(EMPTY);
  const [status, setStatus] = useState<BloomStatus>(isApiConfigured() ? "loading" : "unavailable");
  const [syncMessage, setSyncMessage] = useState<string | null>(null);
  // Source of truth for async flows (queue flushes read the latest state, not a render snapshot).
  const cacheRef = useRef(cache);
  const flushing = useRef<Promise<void> | null>(null);

  const replaceCache = useCallback((next: Cache) => {
    cacheRef.current = next;
    setCache(next);
  }, []);

  const update = useCallback(
    (patch: Partial<Cache>) => {
      const next = { ...cacheRef.current, ...patch };
      replaceCache(next);
      setHealthValue(CACHE_KEY, JSON.stringify(next)).catch(() => undefined);
    },
    [replaceCache],
  );

  const handleError = useCallback((error: unknown): never => {
    if (error instanceof OfflineError) setStatus("offline");
    if (error instanceof ApiError && error.status === 401) setStatus("not_linked");
    throw error;
  }, []);

  /** Sends queued garden operations; replays them on the server state after a conflict. */
  const flushQueue = useCallback(async () => {
    // One flush at a time: operations queued meanwhile are picked up by the flush under way.
    flushing.current ??= flushGardenQueue<GardenSnapshot>({
      read: () => cacheRef.current,
      write: update,
      send: (baseVersion, operations) =>
        api<GardenSnapshot>("/v1/garden/operations", { method: "POST", body: { baseVersion, operations } }),
      fetchGarden: () => api<GardenSnapshot>("/v1/garden"),
      isRefusal: (error) => error instanceof ApiError && [400, 409, 422].includes(error.status),
      catalogue: GARDEN_OBJECTS_BY_SLUG,
    })
      .then((dropped) => {
        if (dropped)
          setSyncMessage(
            `${dropped} modification(s) du jardin n'ont pas pu être appliquées : le jardin avait changé sur un autre appareil.`,
          );
      })
      .catch(handleError)
      .finally(() => {
        flushing.current = null;
      });
    await flushing.current;
  }, [handleError, update]);

  /** Never blocks the garden: without an answer, the last known advantages stay. */
  const refreshAdvantages = useCallback(async () => {
    try {
      const advantages = await api<Advantages>(giftsPath());
      // Signed out meanwhile: the next person to use the phone must find nothing.
      if (await hasServerSession()) update({ advantages });
    } catch {
      // Offline or refused: tried again with the next refresh.
    }
  }, [update]);

  const refresh = useCallback(async () => {
    if (!isApiConfigured() || !user) return;
    if (!(await hasServerSession())) {
      setStatus("not_linked");
      return;
    }
    try {
      await flushQueue();
      const [snapshot, today, profile] = await Promise.all([
        api<GardenSnapshot>("/v1/garden"),
        api<{ mission: MissionView | null; reason?: string }>("/v1/missions/today"),
        api<ServerProfile>("/v1/profile"),
      ]);
      update({
        // An object moved during the request is not in this answer yet: keep the local garden.
        ...(cacheRef.current.queue.length ? {} : { snapshot }),
        today: today.mission,
        todayReason: today.reason,
        profile: toProfile(profile),
      });
      setStatus("ready");
      void refreshAdvantages();
    } catch (error) {
      if (error instanceof OfflineError) setStatus("offline");
      else if (error instanceof ApiError && error.status === 401) setStatus("not_linked");
      else setStatus("offline");
    }
  }, [flushQueue, refreshAdvantages, update, user]);

  // Load the encrypted cache, then refresh from the server.
  useEffect(() => {
    let active = true;
    // Signed out: nothing is loaded and the cache is hidden (see `visible` below).
    if (!user) return;
    getHealthValue(CACHE_KEY)
      .then((raw) => {
        if (active && raw) replaceCache({ ...EMPTY, ...(JSON.parse(raw) as Cache) });
      })
      .catch(() => undefined)
      .finally(() => {
        if (active) void refresh();
      });
    return () => {
      active = false;
    };
  }, [user, refresh, replaceCache]);

  useEffect(
    () =>
      onSessionChange((signedIn) =>
        signedIn ? void refresh() : setStatus(isApiConfigured() ? "not_linked" : "unavailable"),
      ),
    [refresh],
  );

  useEffect(() => {
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") void refresh();
    });
    return () => subscription.remove();
  }, [refresh]);

  const link = useCallback(
    async (password: string) => {
      if (!user) throw new Error(tCommon("signInFirst"));
      await linkServerAccount({
        email: user.email,
        password,
        firstName: user.firstName,
        privacyPolicyVersion: PRIVACY_POLICY_VERSION,
      });
      await refresh();
    },
    [refresh, user],
  );

  const missionAction = useCallback(
    async (id: string, event: "accept" | "start" | "skip" | "postpone") => {
      try {
        const result = await api<{ mission: MissionView }>(`/v1/missions/${id}/${event}`, { method: "POST" });
        // An extra mission is not today's mission: only today's one is kept in the cache.
        if (cacheRef.current.today?.id === id) {
          update({
            today: result.mission.state === "SKIPPED" || result.mission.state === "AVAILABLE" ? null : result.mission,
          });
        }
        if (event === "skip" || event === "postpone") await refresh();
        return result.mission;
      } catch (error) {
        return handleError(error);
      }
    },
    [handleError, refresh, update],
  );

  const completeMission = useCallback(
    async (id: string, proof: CompletionProof) => {
      try {
        const result = await api<{
          mission: MissionView;
          reward: GrantedReward;
          points?: number;
          unlocked?: GrantedReward["unlocked"];
        }>(`/v1/missions/${id}/complete`, {
          method: "POST",
          body: { proof },
        });
        const reward = { ...result.reward, points: result.points, unlocked: result.unlocked };
        update({
          lastReward: reward,
          today: cacheRef.current.today?.id === id ? result.mission : cacheRef.current.today,
        });
        // Pending moves first: the fresh garden then contains them and the new reward.
        await flushQueue().catch(() => undefined);
        const snapshot = await api<GardenSnapshot>("/v1/garden");
        if (!cacheRef.current.queue.length) update({ snapshot });
        await refreshAdvantages();
        return reward;
      } catch (error) {
        return handleError(error);
      }
    },
    [flushQueue, handleError, refreshAdvantages, update],
  );

  const drawExtraMission = useCallback(async () => {
    try {
      const result = await api<{ mission: MissionView | null }>("/v1/missions/extra", { method: "POST" });
      return result.mission;
    } catch (error) {
      return handleError(error);
    }
  }, [handleError]);

  const applyGarden = useCallback(
    async (operations: GardenOperation[]) => {
      const { snapshot, queue, queueBaseVersion } = cacheRef.current;
      if (!snapshot) return;
      // Optimistic local application with the same rules as the server.
      const local = replayOperations(
        snapshot.garden,
        inventoryFromRecord(snapshot.inventory),
        operations,
        GARDEN_OBJECTS_BY_SLUG,
        new Date(),
      );
      if (local.dropped.length) throw new Error("Cet emplacement n'est pas disponible.");
      update({
        snapshot: { ...snapshot, garden: local.state, inventory: inventoryToRecord(local.inventory) },
        queue: [...queue, ...operations],
        queueBaseVersion: queueBaseVersion ?? snapshot.garden.version,
      });
      try {
        await flushQueue();
      } catch (error) {
        if (!(error instanceof OfflineError)) throw error; // offline: kept in the queue, sent later
      }
    },
    [flushQueue, update],
  );

  const completeProfileSection = useCallback(
    async (section: Parameters<BloomContextValue["completeProfileSection"]>[0]) => {
      try {
        const result = await api<{ reward: GrantedReward }>(`/v1/profile/sections/${section}/complete`, {
          method: "POST",
        });
        if (!result.reward.alreadyGranted) update({ lastReward: result.reward });
        return result.reward;
      } catch {
        return null; // never block the user on a reward
      }
    },
    [update],
  );

  const saveProfile = useCallback(
    async (patch: Parameters<BloomContextValue["saveProfile"]>[0]) => {
      const current = cacheRef.current.profile;
      const next = {
        ageRange: patch.ageRange !== undefined ? patch.ageRange : (current?.ageRange ?? null),
        lifeStages: patch.lifeStages ?? current?.lifeStages ?? [],
        optOutTopics: patch.optOutTopics ?? current?.optOutTopics ?? [],
        preferredCategories: patch.preferredCategories ?? current?.preferredCategories ?? [],
      };
      await api("/v1/profile", { method: "PUT", body: next });
      const profile = await api<ServerProfile>("/v1/profile");
      update({ profile: toProfile(profile) });
    },
    [update],
  );

  const setPersonalisation = useCallback(
    async (granted: boolean) => {
      await api("/v1/me/consents", {
        method: "POST",
        body: { kind: "personalisation", version: "2026-12-19", granted },
      });
      const profile = await api<ServerProfile>("/v1/profile");
      update({ profile: toProfile(profile) });
    },
    [update],
  );

  const clearLocal = useCallback(async () => {
    await removeHealthValue(CACHE_KEY).catch(() => undefined);
    replaceCache(EMPTY);
  }, [replaceCache]);

  const signOut = useCallback(async () => {
    await signOutServer();
    await clearLocal();
  }, [clearLocal]);

  const track = useCallback<BloomContextValue["track"]>(
    (name, value) => {
      if (status !== "ready") return;
      void api("/v1/events", { method: "POST", body: value === undefined ? { name } : { name, value } }).catch(
        () => undefined,
      );
    },
    [status],
  );

  // Never expose a previous session's garden while signed out.
  const visible = user ? cache : EMPTY;
  const value = useMemo(
    () => ({
      ...visible,
      status,
      syncMessage,
      refresh,
      refreshAdvantages,
      link,
      missionAction,
      completeMission,
      drawExtraMission,
      applyGarden,
      completeProfileSection,
      saveProfile,
      setPersonalisation,
      signOut,
      clearLocal,
      track,
    }),
    [
      visible,
      status,
      syncMessage,
      refresh,
      refreshAdvantages,
      link,
      missionAction,
      completeMission,
      drawExtraMission,
      applyGarden,
      completeProfileSection,
      saveProfile,
      setPersonalisation,
      signOut,
      clearLocal,
      track,
    ],
  );
  return <BloomContext.Provider value={value}>{children}</BloomContext.Provider>;
}

export function useBloom(): BloomContextValue {
  const value = useContext(BloomContext);
  if (!value) throw new Error("useBloom must be used inside BloomProvider");
  return value;
}
