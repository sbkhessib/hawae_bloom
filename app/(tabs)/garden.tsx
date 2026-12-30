import { Ionicons } from "@expo/vector-icons";
import { router, useIsFocused, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { SafeAreaView, useSafeAreaInsets } from "react-native-safe-area-context";
import { ambiencePhase } from "@/components/garden/garden-ambience";
import { GardenCamera, type CameraMode } from "@/components/garden/garden-camera";
import { DockButton, RoundButton, SettingsPanel, Sheet } from "@/components/garden/garden-hud";
import { toWorld } from "@/components/garden/garden-land";
import { GardenView } from "@/components/garden/garden-view";
import { ObjectAdvantage } from "@/components/garden/object-advantage";
import { RARITY_COLORS, rarityLabel } from "@/components/garden/rarity";
import { MascotCompanion } from "@/components/mascot";
import { Card, DecorativeBackdrop, Eyebrow, Page } from "@/components/ui";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import { growthStage, ZONES, type GardenOperation, type Rotation } from "@/shared/garden/engine";
import { FLIP, IS_RTL } from "@/src/i18n/core";
import { collectionName, objectDescription, objectName, zoneName } from "@/src/i18n/texts/catalog";
import { tGarden as t } from "@/src/i18n/texts/garden";
import { tGifts } from "@/src/i18n/texts/gifts";
import { useGardenSettings } from "@/src/lib/garden-settings";
import { useGardenSound } from "@/src/lib/garden-sound";
import { newItemId } from "@/src/lib/garden-sync";
import { advantageOf, gardenBadges, INVENTORY_FILTERS, matchesFilter, type InventoryFilter } from "@/src/lib/gifts";
import { useBloom } from "@/src/state/bloom-context";
import { setImmersed, useImmersed } from "@/src/state/immersion";
import { colors } from "@/src/theme/colors";

type Placing = { kind: "new"; objectSlug: string } | { kind: "move"; itemId: string } | null;
type Panel = "inventory" | "settings" | "notebook" | null;

export default function GardenScreen() {
  const bloom = useBloom();
  if (bloom.snapshot && bloom.status !== "unavailable" && bloom.status !== "not_linked")
    return <LivingGarden snapshot={bloom.snapshot} />;
  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          <View style={styles.header}>
            <View style={styles.flex}>
              <Eyebrow>{t("eyebrow")}</Eyebrow>
              <Text accessibilityRole="header" style={styles.title}>
                {t("titleStart")}
                <Text style={styles.accent}>{t("titleAccent")}</Text>
              </Text>
            </View>
            <MascotCompanion side="end" />
          </View>
          <Text style={styles.subtitle}>{t("subtitle")}</Text>
          {bloom.status === "unavailable" ? (
            <Card style={styles.notice}>
              <Ionicons name="leaf-outline" size={22} color={colors.teal} />
              <Text style={styles.noticeText}>{t("unavailable")}</Text>
            </Card>
          ) : bloom.status === "not_linked" ? (
            <ActivateGarden />
          ) : (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.rose} />
              <Text style={styles.loadingText}>{t("preparing")}</Text>
            </View>
          )}
          <Links />
        </ScrollView>
      </SafeAreaView>
    </Page>
  );
}

/** The garden fills the screen; everything else floats over it and can be hidden. */
function LivingGarden({ snapshot }: { snapshot: NonNullable<ReturnType<typeof useBloom>["snapshot"]> }) {
  const bloom = useBloom();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const { settings, change, reduceMotion } = useGardenSettings();
  const [camera] = useState(() => new GardenCamera());
  const [cameraMode, setCameraMode] = useState<CameraMode>("explore");
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [placing, setPlacing] = useState<Placing>(null);
  const [building, setBuilding] = useState(false);
  const [panel, setPanel] = useState<Panel>(null);
  const [message, setMessage] = useState("");
  /** An object looked at from the inventory, without placing it. */
  const [viewedSlug, setViewedSlug] = useState<string | null>(null);
  const [filter, setFilter] = useState<InventoryFilter>("all");
  const immersed = useImmersed();
  const focused = useIsFocused();
  const { track, advantages, status } = bloom;
  const badges = useMemo(() => gardenBadges(advantages), [advantages]);
  const night =
    settings.phase === "auto"
      ? ["night", "dusk"].includes(ambiencePhase(new Date()))
      : ["night", "dusk"].includes(settings.phase);
  const play = useGardenSound(settings, { active: focused, night });

  useEffect(() => {
    if (status === "ready") track("garden_view");
  }, [status, track]);
  // The tab bar always comes back when she leaves the garden.
  useEffect(() => {
    if (!focused) setImmersed(false);
    return () => setImmersed(false);
  }, [focused]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(""), 4500);
    return () => clearTimeout(timer);
  }, [message]);

  const onLoaded = useCallback((ms: number) => track("garden_load_ms", ms), [track]);
  const onFallback = useCallback(() => track("garden_fallback_2d"), [track]);

  const { garden, inventory } = snapshot;
  const selected = garden.items.find((item) => item.id === selectedItemId) ?? null;
  const shownSlug = selected?.objectSlug ?? viewedSlug;
  const shownObject = shownSlug ? GARDEN_OBJECTS_BY_SLUG.get(shownSlug) : undefined;
  const advantage = shownSlug ? advantageOf(advantages, shownSlug) : null;
  const moving = placing?.kind === "move" ? garden.items.find(({ id }) => id === placing.itemId) : undefined;
  // Planting a seed places the plant it grows into: the free cells are those of the plant.
  const placingObject = placing?.kind === "new" ? GARDEN_OBJECTS_BY_SLUG.get(placing.objectSlug) : undefined;
  const placingSlug = placingObject?.growsInto ?? placingObject?.slug ?? moving?.objectSlug ?? null;
  // The usual inventory; a filter also finds the objects already placed, and those still to unlock.
  const placedSlugs = new Set(garden.items.map((item) => item.objectSlug));
  const entries: { slug: string; quantity: number; place: "stock" | "garden" | "locked" }[] =
    filter === "all"
      ? Object.entries(inventory).map(([slug, quantity]) => ({ slug, quantity, place: "stock" }))
      : [...new Set((advantages?.advantages ?? []).map(({ objectSlug }) => objectSlug))]
          .filter((slug) => matchesFilter(advantageOf(advantages, slug), filter))
          .map((slug) => {
            const quantity = inventory[slug] ?? 0;
            return { slug, quantity, place: quantity ? "stock" : placedSlugs.has(slug) ? "garden" : "locked" };
          });

  function look(item: { x: number; z: number } | undefined) {
    if (item) camera.focus(toWorld(item.x), toWorld(item.z));
  }
  function view(slug: string) {
    const item = garden.items.find(({ objectSlug }) => objectSlug === slug);
    setPlacing(null);
    setPanel(null);
    setSelectedItemId(item?.id ?? null);
    setViewedSlug(slug);
    look(item);
  }
  function closeCard() {
    setSelectedItemId(null);
    setViewedSlug(null);
  }
  function open(next: Panel) {
    closeCard();
    setPlacing(null);
    setPanel(panel === next ? null : next);
  }
  function changeCamera(mode: CameraMode) {
    camera.setMode(mode);
    setCameraMode(mode);
  }
  function build(on: boolean) {
    setBuilding(on);
    setPlacing(null);
    setPanel(null);
    if (!on) closeCard();
    changeCamera(on ? "build" : "explore");
  }

  const onSelectItem = useCallback(
    (id: string | null) => {
      if (immersed) {
        setMessage("");
        return setImmersed(false);
      }
      setViewedSlug(null);
      setPanel(null);
      setSelectedItemId(id);
      const item = garden.items.find((entry) => entry.id === id);
      if (item) camera.focus(toWorld(item.x), toWorld(item.z));
    },
    [immersed, garden.items, camera],
  );

  async function run(operations: GardenOperation[], done: string, sound = false) {
    setMessage("");
    try {
      await bloom.applyGarden(operations);
      setMessage(done);
      if (sound) play("place");
      track("garden_interaction");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("actionFailed"));
    }
  }
  function onSelectCell(x: number, z: number) {
    if (!placing) return;
    if (placing.kind === "new")
      void run(
        [{ type: "place", itemId: newItemId(), objectSlug: placing.objectSlug, x, z, rotation: 0 }],
        t("added"),
        true,
      );
    else if (moving)
      void run([{ type: "move", itemId: placing.itemId, x, z, rotation: moving.rotation }], t("moved"), true);
    setPlacing(null);
  }
  // The scene keeps its own listener: a stable one avoids setting it again at each render.
  const cellRef = useRef(onSelectCell);
  useEffect(() => {
    cellRef.current = onSelectCell;
  });
  const selectCell = useCallback((x: number, z: number) => cellRef.current(x, z), []);

  const walletOpen = Boolean(
    advantages && (advantages.enabled || advantages.advantages.length || advantages.older.length),
  );
  const sheetHeight = Math.round(height * 0.5);
  const plain = settings.mode === "2d";
  // The chosen object stays visible above its card.
  const covered = !immersed && !placing && Boolean(shownObject);
  useEffect(() => {
    camera.cover(covered ? 0.5 : 0);
  }, [camera, covered]);

  return (
    <View style={styles.full}>
      <GardenView
        garden={garden}
        selectedItemId={selectedItemId}
        building={building}
        placing={placingSlug}
        badges={badges}
        camera={camera}
        settings={settings}
        reduceMotion={reduceMotion}
        onSelectItem={onSelectItem}
        onSelectCell={selectCell}
        onLoaded={onLoaded}
        onFallback={onFallback}
      />
      {immersed ? (
        <View pointerEvents="none" style={[styles.toastWrap, { bottom: insets.bottom + 24 }]}>
          {message ? (
            <Text accessibilityRole="alert" style={styles.toast}>
              {message}
            </Text>
          ) : null}
        </View>
      ) : (
        <View pointerEvents="box-none" style={[styles.hud, { paddingTop: insets.top + 8 }]}>
          <View pointerEvents="box-none" style={styles.top}>
            <RoundButton
              icon={IS_RTL ? "chevron-forward" : "chevron-back"}
              label={t("back")}
              onPress={() => router.push("/" as Href)}
            />
            {advantages?.enabled ? (
              <Pressable accessibilityRole="button" onPress={() => router.push("/gifts" as Href)} style={styles.pill}>
                <Ionicons name="star" size={16} color="#C9A84C" />
                <Text maxFontSizeMultiplier={1.3} style={styles.pillText}>
                  {tGifts("pointsValue", { points: advantages.balance })}
                </Text>
              </Pressable>
            ) : null}
            <View style={styles.flex} pointerEvents="none" />
            <RoundButton
              icon="eye-off-outline"
              label={t("hide")}
              onPress={() => {
                open(null);
                setImmersed(true);
                setMessage(t("hideHint"));
              }}
            />
          </View>
          <View pointerEvents="box-none" style={[styles.side, { top: insets.top + 64 }]}>
            <RoundButton
              icon="options-outline"
              label={t("settings")}
              active={panel === "settings"}
              onPress={() => open("settings")}
            />
            {plain ? null : (
              <>
                <RoundButton icon="locate-outline" label={t("recenter")} onPress={() => camera.recenter()} />
                <RoundButton icon="add" label={t("zoomIn")} onPress={() => camera.zoom(1.3)} />
                <RoundButton icon="remove" label={t("zoomOut")} onPress={() => camera.zoom(1 / 1.3)} />
              </>
            )}
          </View>
          <View style={styles.flex} pointerEvents="none" />

          <View pointerEvents="box-none" style={styles.bottom}>
            {status === "offline" ? (
              <View accessibilityRole="alert" style={styles.offline}>
                <Ionicons name="cloud-offline-outline" size={18} color={colors.ink} />
                <Text style={styles.offlineText}>
                  {t("offline")}{" "}
                  {bloom.queue.length ? t("offlineQueued", { count: bloom.queue.length }) : t("offlineLater")}
                </Text>
              </View>
            ) : null}
            {message || bloom.syncMessage ? (
              <Text accessibilityRole="alert" style={styles.toast}>
                {message || bloom.syncMessage}
              </Text>
            ) : null}
            {placing ? (
              <View style={styles.banner}>
                <Ionicons name="hand-left-outline" size={19} color={colors.ink} />
                <Text style={styles.bannerText}>{placing.kind === "new" ? t("placingNew") : t("placingMove")}</Text>
                <Pressable accessibilityRole="button" onPress={() => setPlacing(null)} style={styles.cancel}>
                  <Text style={styles.cancelText}>{t("cancel")}</Text>
                </Pressable>
              </View>
            ) : building && !panel && !shownObject ? (
              <View style={styles.banner}>
                <Text style={styles.bannerText}>{t("buildHint")}</Text>
              </View>
            ) : null}

            {panel === "settings" ? (
              <Sheet title={t("settings")} onClose={() => setPanel(null)} height={sheetHeight}>
                <SettingsPanel
                  settings={settings}
                  change={change}
                  cameraMode={cameraMode}
                  onCameraMode={changeCamera}
                />
              </Sheet>
            ) : panel === "notebook" ? (
              <Sheet title={t("notebookTitle")} onClose={() => setPanel(null)} height={sheetHeight}>
                <Notebook snapshot={snapshot} />
              </Sheet>
            ) : panel === "inventory" ? (
              <Sheet title={t("dockInventory")} onClose={() => setPanel(null)} height={sheetHeight}>
                <InventoryPanel
                  entries={entries}
                  filter={filter}
                  onFilter={setFilter}
                  onView={view}
                  onPlace={(slug) => {
                    setPanel(null);
                    setPlacing({ kind: "new", objectSlug: slug });
                    if (!building && !plain) changeCamera("build");
                  }}
                />
              </Sheet>
            ) : shownObject && !placing ? (
              <Sheet title={objectName(shownObject.slug)} onClose={closeCard} height={sheetHeight}>
                <Text style={[styles.rarity, { color: RARITY_COLORS[shownObject.rarity] }]}>
                  {rarityLabel(shownObject.rarity)}
                  {shownObject.collections?.length
                    ? ` · ${shownObject.collections.map(collectionName).join(", ")}`
                    : ""}
                </Text>
                <Text style={styles.text}>{objectDescription(shownObject.slug)}</Text>
                {selected && shownObject.growthStages > 1 ? (
                  <Text style={styles.growth}>
                    {t("growth", {
                      stage: growthStage(selected, shownObject, new Date()) + 1,
                      total: shownObject.growthStages,
                    })}
                  </Text>
                ) : null}
                {selected ? (
                  <View style={styles.actions}>
                    <Action
                      icon="refresh"
                      label={t("rotate")}
                      onPress={() =>
                        void run(
                          [
                            {
                              type: "move",
                              itemId: selected.id,
                              x: selected.x,
                              z: selected.z,
                              rotation: ((selected.rotation + 90) % 360) as Rotation,
                            },
                          ],
                          t("rotated"),
                        )
                      }
                    />
                    <Action
                      icon="move"
                      label={t("move")}
                      onPress={() => {
                        setPlacing({ kind: "move", itemId: selected.id });
                        if (!building && !plain) changeCamera("build");
                      }}
                    />
                    <Action
                      icon="archive-outline"
                      label={t("store")}
                      onPress={() => {
                        void run([{ type: "store", itemId: selected.id }], t("stored"));
                        closeCard();
                      }}
                    />
                  </View>
                ) : (inventory[shownObject.slug] ?? 0) > 0 ? (
                  <View style={styles.actions}>
                    <Action
                      icon="leaf-outline"
                      label={t("place")}
                      onPress={() => {
                        setViewedSlug(null);
                        setPlacing({ kind: "new", objectSlug: shownObject.slug });
                      }}
                    />
                  </View>
                ) : null}
                {advantage && advantages ? (
                  <ObjectAdvantage
                    key={`${advantage.id}:${shownObject.slug}`}
                    advantage={advantage}
                    data={advantages}
                    offline={status !== "ready"}
                    onChanged={bloom.refreshAdvantages}
                  />
                ) : null}
              </Sheet>
            ) : null}

            <View style={styles.dock}>
              <DockButton
                icon="cube-outline"
                label={t("dockInventory")}
                active={panel === "inventory"}
                onPress={() => open("inventory")}
              />
              <DockButton
                icon="flag-outline"
                label={t("dockMissions")}
                onPress={() => router.push("/missions" as Href)}
              />
              <DockButton
                icon={building ? "checkmark" : "color-palette-outline"}
                label={building ? t("dockDone") : t("dockBuild")}
                active={building}
                onPress={() => build(!building)}
              />
              {walletOpen ? (
                <DockButton
                  icon="gift-outline"
                  label={t("dockAdvantages")}
                  dot={badges.size > 0}
                  onPress={() => {
                    setFilter("available");
                    open("inventory");
                  }}
                />
              ) : null}
              <DockButton
                icon="book-outline"
                label={t("dockNotebook")}
                active={panel === "notebook"}
                onPress={() => open("notebook")}
              />
            </View>
          </View>
        </View>
      )}
    </View>
  );
}

type Entry = { slug: string; quantity: number; place: "stock" | "garden" | "locked" };

function InventoryPanel({
  entries,
  filter,
  onFilter,
  onView,
  onPlace,
}: {
  entries: readonly Entry[];
  filter: InventoryFilter;
  onFilter: (filter: InventoryFilter) => void;
  onView: (slug: string) => void;
  onPlace: (slug: string) => void;
}) {
  const { advantages } = useBloom();
  return (
    <>
      {advantages?.advantages.length ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          accessibilityRole="radiogroup"
          accessibilityLabel={tGifts("filterLabel")}
          contentContainerStyle={styles.filters}
        >
          {INVENTORY_FILTERS.map((value) => (
            <Pressable
              key={value}
              accessibilityRole="radio"
              accessibilityState={{ selected: filter === value }}
              onPress={() => onFilter(value)}
              style={[styles.filter, filter === value && styles.filterActive]}
            >
              <Text style={[styles.filterText, filter === value && styles.filterTextActive]}>
                {tGifts(`filter_${value}`)}
              </Text>
            </Pressable>
          ))}
        </ScrollView>
      ) : null}
      {entries.length ? null : (
        <Text style={styles.text}>{filter === "all" ? t("inventoryEmpty") : tGifts("filterEmpty")}</Text>
      )}
      <View style={styles.inventory}>
        {entries.map(({ slug, quantity, place }) => {
          const object = GARDEN_OBJECTS_BY_SLUG.get(slug);
          if (!object) return null;
          const own = advantageOf(advantages, slug);
          const verb = object.kind === "seed" ? t("plant") : t("place");
          return (
            <View key={slug} style={styles.item}>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                  place === "stock"
                    ? t("inStock", { name: objectName(slug), count: quantity, action: verb })
                    : tGifts("info", { name: objectName(slug) })
                }
                onPress={() => (place === "stock" ? onPlace(slug) : onView(slug))}
                style={styles.flex}
              >
                <Text style={[styles.itemRarity, { color: RARITY_COLORS[object.rarity] }]}>
                  {rarityLabel(object.rarity)}
                </Text>
                <Text style={styles.itemName}>{objectName(slug)}</Text>
                <Text style={styles.itemMeta}>
                  {place === "stock"
                    ? `× ${quantity} · ${verb}`
                    : place === "garden"
                      ? tGifts("placed")
                      : tGifts("toUnlock")}
                </Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={tGifts("info", { name: objectName(slug) })}
                onPress={() => onView(slug)}
                style={styles.info}
              >
                <Ionicons
                  name={own ? "star" : "information-circle-outline"}
                  size={own ? 17 : 21}
                  color={own ? "#C9A84C" : colors.muted}
                />
              </Pressable>
            </View>
          );
        })}
      </View>
      {advantages && (advantages.enabled || advantages.advantages.length || advantages.older.length) ? (
        <Pressable accessibilityRole="button" onPress={() => router.push("/gifts" as Href)} style={styles.wallet}>
          <Ionicons name="star" size={16} color="#C9A84C" />
          <Text style={styles.walletText}>{tGifts("walletLink")}</Text>
          <Ionicons name="chevron-forward" style={FLIP} size={18} color={colors.muted} />
        </Pressable>
      ) : null}
    </>
  );
}

/** Progress, zones and the other pages of Bloom. */
function Notebook({ snapshot }: { snapshot: NonNullable<ReturnType<typeof useBloom>["snapshot"]> }) {
  const { garden, completedMissions } = snapshot;
  return (
    <>
      <Text style={styles.text}>{t("subtitle")}</Text>
      <View style={styles.stats}>
        <Stat value={completedMissions} label={t("statMissions")} />
        <Stat value={garden.items.length} label={t("statItems")} />
        <Stat value={`${garden.unlockedZones.length}/${ZONES.length}`} label={t("statZones")} />
      </View>
      {ZONES.map((zone) => {
        const isOpen = garden.unlockedZones.includes(zone.id);
        return (
          <View key={zone.id} style={styles.zoneRow}>
            <Ionicons
              name={isOpen ? "lock-open-outline" : "lock-closed-outline"}
              size={17}
              color={isOpen ? colors.teal : colors.muted}
            />
            <Text style={styles.zoneName}>{zoneName(zone.id)}</Text>
            <Text style={styles.zoneMeta}>
              {isOpen ? t("zoneOpen") : t("zoneOpensAfter", { count: zone.unlockAtMissions })}
            </Text>
          </View>
        );
      })}
      <Links />
    </>
  );
}

function Links() {
  return (
    <View style={styles.links}>
      <LinkCard icon="flag-outline" title={t("linkMissions")} text={t("linkMissionsText")} href="/missions" />
      <LinkCard
        icon="albums-outline"
        title={t("linkCollections")}
        text={t("linkCollectionsText")}
        href="/collections"
      />
      <LinkCard icon="school-outline" title={t("linkAcademy")} text={t("linkAcademyText")} href="/academy" />
    </View>
  );
}

function ActivateGarden() {
  const bloom = useBloom();
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  async function activate() {
    setBusy(true);
    setError("");
    try {
      await bloom.link(password);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t("activateFailed"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card style={styles.activate}>
      <Ionicons name="leaf" size={28} color={colors.teal} />
      <Text style={styles.activateTitle}>{t("activateTitle")}</Text>
      <Text style={styles.noticeText}>{t("activateText")}</Text>
      <TextInput
        accessibilityLabel={t("password")}
        value={password}
        onChangeText={setPassword}
        secureTextEntry
        autoCapitalize="none"
        placeholder={t("passwordPlaceholder")}
        placeholderTextColor={colors.muted}
        style={styles.input}
        onSubmitEditing={() => void activate()}
      />
      {error ? (
        <Text accessibilityRole="alert" style={styles.error}>
          {error}
        </Text>
      ) : null}
      <Pressable
        accessibilityRole="button"
        disabled={busy || password.length < 8}
        onPress={() => void activate()}
        style={[styles.primary, (busy || password.length < 8) && styles.disabled]}
      >
        {busy ? <ActivityIndicator color={colors.paper} /> : <Text style={styles.primaryText}>{t("activate")}</Text>}
      </Pressable>
    </Card>
  );
}

function Stat({ value, label }: { value: number | string; label: string }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text maxFontSizeMultiplier={1.2} style={styles.statLabel}>
        {label}
      </Text>
    </View>
  );
}

function Action({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={styles.action}>
      <Ionicons name={icon} size={17} color={colors.teal} />
      <Text style={styles.actionText}>{label}</Text>
    </Pressable>
  );
}

function LinkCard({
  icon,
  title,
  text,
  href,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  title: string;
  text: string;
  href: string;
}) {
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push(href as Href)}>
      <Card style={styles.linkCard}>
        <View style={styles.linkIcon}>
          <Ionicons name={icon} size={21} color={colors.teal} />
        </View>
        <View style={styles.flex}>
          <Text style={styles.linkTitle}>{title}</Text>
          <Text style={styles.linkText}>{text}</Text>
        </View>
        <Ionicons name="chevron-forward" style={FLIP} size={18} color={colors.muted} />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  safe: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  header: { zIndex: 10, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  title: { marginTop: 8, color: colors.ink, fontSize: 29, lineHeight: 35, fontWeight: "900" },
  accent: { color: colors.roseDeep },
  subtitle: { marginTop: 8, marginBottom: 16, color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  notice: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  noticeText: { flex: 1, color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  loading: { padding: 30, alignItems: "center", gap: 10 },
  stats: { marginTop: 12, flexDirection: "row", gap: 8, marginBottom: 12 },
  stat: {
    flex: 1,
    paddingVertical: 12,
    paddingHorizontal: 9,
    borderRadius: 16,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
  },
  statValue: { color: colors.teal, fontSize: 22, fontWeight: "900" },
  statLabel: { marginTop: 2, color: colors.inkSoft, fontSize: 13, lineHeight: 18 },
  rarity: { fontSize: 13, fontWeight: "900", letterSpacing: 0.4, textTransform: "uppercase" },
  growth: { marginTop: 6, color: colors.teal, fontSize: 13, fontWeight: "800" },
  actions: { marginTop: 12, flexDirection: "row", gap: 8 },
  action: {
    flex: 1,
    minHeight: 44,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cream,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
  },
  actionText: { color: colors.teal, fontSize: 13, fontWeight: "900" },
  filters: { gap: 8, paddingEnd: 8, paddingBottom: 10 },
  filter: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderRadius: 22,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.paper,
    justifyContent: "center",
  },
  filterActive: { backgroundColor: colors.teal, borderColor: colors.teal },
  filterText: { color: colors.inkSoft, fontSize: 14, fontWeight: "800" },
  filterTextActive: { color: colors.paper },
  wallet: { minHeight: 48, marginTop: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  walletText: { flex: 1, color: colors.teal, fontSize: 15, fontWeight: "900" },
  zoneRow: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 8 },
  zoneName: { flex: 1, color: colors.ink, fontSize: 14, fontWeight: "800" },
  zoneMeta: { color: colors.inkSoft, fontSize: 13 },
  links: { marginTop: 22, gap: 10 },
  linkCard: { flexDirection: "row", alignItems: "center", gap: 12 },
  linkIcon: {
    width: 42,
    height: 42,
    borderRadius: 14,
    backgroundColor: colors.tealMist,
    alignItems: "center",
    justifyContent: "center",
  },
  linkTitle: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  linkText: { marginTop: 2, color: colors.inkSoft, fontSize: 13, lineHeight: 18 },
  activate: { alignItems: "flex-start", gap: 10 },
  activateTitle: { color: colors.ink, fontSize: 19, fontWeight: "900" },
  input: {
    alignSelf: "stretch",
    minHeight: 48,
    borderRadius: 13,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cream,
    paddingHorizontal: 12,
    color: colors.ink,
    fontSize: 15,
  },
  error: { color: colors.danger, fontSize: 13, fontWeight: "700" },
  primary: {
    alignSelf: "stretch",
    minHeight: 50,
    borderRadius: 15,
    backgroundColor: colors.teal,
    alignItems: "center",
    justifyContent: "center",
  },
  primaryText: { color: colors.paper, fontSize: 15, fontWeight: "900" },
  disabled: { opacity: 0.5 },
  loadingText: { color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  full: { flex: 1, backgroundColor: "#EAF1EA" },
  hud: { ...StyleSheet.absoluteFill, paddingHorizontal: 12, paddingBottom: 10 },
  top: { flexDirection: "row", alignItems: "center", gap: 8 },
  side: { position: "absolute", end: 12, gap: 8 },
  pill: {
    minHeight: 46,
    paddingHorizontal: 15,
    borderRadius: 23,
    backgroundColor: colors.paper,
    opacity: 0.94,
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  pillText: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  bottom: { gap: 8 },
  dock: { padding: 5, borderRadius: 22, backgroundColor: colors.paper, opacity: 0.96, flexDirection: "row", gap: 2 },
  offline: {
    padding: 11,
    borderRadius: 16,
    backgroundColor: colors.warningSoft,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  offlineText: { flex: 1, color: colors.ink, fontSize: 14, lineHeight: 19 },
  toastWrap: { position: "absolute", start: 12, end: 12 },
  toast: {
    alignSelf: "center",
    overflow: "hidden",
    paddingVertical: 9,
    paddingHorizontal: 16,
    borderRadius: 18,
    backgroundColor: colors.paper,
    color: colors.teal,
    fontSize: 14,
    lineHeight: 20,
    fontWeight: "800",
    textAlign: "center",
  },
  banner: {
    minHeight: 50,
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 18,
    backgroundColor: colors.roseSoft,
    flexDirection: "row",
    alignItems: "center",
    gap: 9,
  },
  bannerText: { flex: 1, color: colors.ink, fontSize: 14, lineHeight: 20, fontWeight: "700" },
  cancel: { minHeight: 44, justifyContent: "center", paddingHorizontal: 6 },
  cancelText: { color: colors.teal, fontSize: 14, fontWeight: "900" },
  text: { color: colors.inkSoft, fontSize: 15, lineHeight: 22 },
  inventory: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  item: {
    flexGrow: 1,
    flexBasis: "46%",
    padding: 11,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.cream,
    flexDirection: "row",
  },
  itemRarity: { fontSize: 12, fontWeight: "900", textTransform: "uppercase" },
  itemName: { marginTop: 3, color: colors.ink, fontSize: 15, lineHeight: 20, fontWeight: "900" },
  itemMeta: { marginTop: 3, color: colors.inkSoft, fontSize: 14 },
  info: { width: 44, height: 44, marginTop: -8, marginEnd: -8, alignItems: "center", justifyContent: "center" },
});
