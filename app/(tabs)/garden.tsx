import { Ionicons } from "@expo/vector-icons";
import { router, type Href } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { GardenView } from "@/components/garden/garden-view";
import { ObjectAdvantage } from "@/components/garden/object-advantage";
import { RARITY_COLORS, rarityLabel } from "@/components/garden/rarity";
import { MascotCompanion } from "@/components/mascot";
import { Card, DecorativeBackdrop, Eyebrow, Page } from "@/components/ui";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import { growthStage, ZONES, type GardenOperation, type Rotation } from "@/shared/garden/engine";
import { newItemId } from "@/src/lib/garden-sync";
import { advantageOf, gardenBadges, INVENTORY_FILTERS, matchesFilter, type InventoryFilter } from "@/src/lib/gifts";
import { useBloom } from "@/src/state/bloom-context";
import { collectionName, objectDescription, objectName, zoneName } from "@/src/i18n/texts/catalog";
import { tGifts } from "@/src/i18n/texts/gifts";
import { tGarden as t } from "@/src/i18n/texts/garden";
import { colors } from "@/src/theme/colors";
import { FLIP } from "@/src/i18n/core";

type Placing = { kind: "new"; objectSlug: string } | { kind: "move"; itemId: string } | null;

export default function GardenScreen() {
  const bloom = useBloom();
  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);
  const [placing, setPlacing] = useState<Placing>(null);
  const [message, setMessage] = useState("");
  /** An object looked at from the inventory, without placing it. */
  const [viewedSlug, setViewedSlug] = useState<string | null>(null);
  const [filter, setFilter] = useState<InventoryFilter>("all");
  const { track, advantages } = bloom;
  const badges = useMemo(() => gardenBadges(advantages), [advantages]);

  useEffect(() => {
    if (bloom.status === "ready") track("garden_view");
  }, [bloom.status, track]);

  const onLoaded = useCallback((ms: number) => track("garden_load_ms", ms), [track]);
  const onFallback = useCallback(() => track("garden_fallback_2d"), [track]);

  const snapshot = bloom.snapshot;
  const selected = snapshot?.garden.items.find((item) => item.id === selectedItemId) ?? null;
  const shownSlug = selected?.objectSlug ?? viewedSlug;
  const selectedObject = shownSlug ? GARDEN_OBJECTS_BY_SLUG.get(shownSlug) : undefined;
  const advantage = shownSlug ? advantageOf(advantages, shownSlug) : null;
  // The usual inventory; a filter also finds the objects already placed, and those still to unlock.
  const placedSlugs = new Set(snapshot?.garden.items.map((item) => item.objectSlug));
  const stocked = Object.entries(snapshot?.inventory ?? {});
  const entries: { slug: string; quantity: number; place: "stock" | "garden" | "locked" }[] =
    filter === "all"
      ? stocked.map(([slug, quantity]) => ({ slug, quantity, place: "stock" }))
      : [...new Set((advantages?.advantages ?? []).map(({ objectSlug }) => objectSlug))]
          .filter((slug) => matchesFilter(advantageOf(advantages, slug), filter))
          .map((slug) => {
            const quantity = snapshot?.inventory[slug] ?? 0;
            return { slug, quantity, place: quantity ? "stock" : placedSlugs.has(slug) ? "garden" : "locked" };
          });

  function view(slug: string) {
    setPlacing(null);
    setSelectedItemId(snapshot?.garden.items.find((item) => item.objectSlug === slug)?.id ?? null);
    setViewedSlug(slug);
  }
  function closeCard() {
    setSelectedItemId(null);
    setViewedSlug(null);
  }

  async function run(operations: GardenOperation[], done: string) {
    setMessage("");
    try {
      await bloom.applyGarden(operations);
      setMessage(done);
      track("garden_interaction");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : t("actionFailed"));
    }
  }

  function onSelectCell(x: number, z: number) {
    if (!placing) return;
    if (placing.kind === "new")
      void run([{ type: "place", itemId: newItemId(), objectSlug: placing.objectSlug, x, z, rotation: 0 }], t("added"));
    else if (selected)
      void run([{ type: "move", itemId: placing.itemId, x, z, rotation: selected.rotation }], t("moved"));
    setPlacing(null);
  }

  return (
    <Page>
      <DecorativeBackdrop />
      <SafeAreaView style={styles.safe} edges={["top"]}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.header}>
            <View style={styles.headerCopy}>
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
          ) : !snapshot ? (
            <View style={styles.loading}>
              <ActivityIndicator color={colors.rose} />
              <Text style={styles.noticeText}>{t("preparing")}</Text>
            </View>
          ) : (
            <>
              {bloom.status === "offline" ? (
                <View accessibilityRole="alert" style={styles.offline}>
                  <Ionicons name="cloud-offline-outline" size={18} color={colors.ink} />
                  <Text style={styles.offlineText}>
                    {t("offline")}{" "}
                    {bloom.queue.length ? t("offlineQueued", { count: bloom.queue.length }) : t("offlineLater")}
                  </Text>
                </View>
              ) : null}
              {bloom.syncMessage ? (
                <Text accessibilityRole="alert" style={styles.message}>
                  {bloom.syncMessage}
                </Text>
              ) : null}

              <View style={styles.stats}>
                <Stat value={snapshot.completedMissions} label={t("statMissions")} />
                <Stat value={snapshot.garden.items.length} label={t("statItems")} />
                <Stat value={`${snapshot.garden.unlockedZones.length}/${ZONES.length}`} label={t("statZones")} />
              </View>

              {placing ? (
                <View style={styles.placingBanner}>
                  <Ionicons name="hand-left-outline" size={18} color={colors.ink} />
                  <Text style={styles.placingText}>{placing.kind === "new" ? t("placingNew") : t("placingMove")}</Text>
                  <Pressable accessibilityRole="button" onPress={() => setPlacing(null)} hitSlop={8}>
                    <Text style={styles.cancel}>{t("cancel")}</Text>
                  </Pressable>
                </View>
              ) : null}

              <GardenView
                garden={snapshot.garden}
                selectedItemId={selectedItemId}
                placing={Boolean(placing)}
                badges={badges}
                onSelectItem={(id) => {
                  setPlacing(null);
                  setViewedSlug(null);
                  setSelectedItemId(id === selectedItemId ? null : id);
                }}
                onSelectCell={onSelectCell}
                onLoaded={onLoaded}
                onFallback={onFallback}
              />
              {message ? (
                <Text accessibilityRole="alert" style={styles.message}>
                  {message}
                </Text>
              ) : null}

              {selectedObject ? (
                <Card style={styles.selection}>
                  <View style={styles.selectionHeader}>
                    <View style={styles.selectionCopy}>
                      <Text style={[styles.rarity, { color: RARITY_COLORS[selectedObject.rarity] }]}>
                        {rarityLabel(selectedObject.rarity)}
                        {selectedObject.collections?.length
                          ? ` · ${selectedObject.collections.map(collectionName).join(", ")}`
                          : ""}
                      </Text>
                      <Text style={styles.selectionTitle}>{objectName(selectedObject.slug)}</Text>
                      <Text style={styles.selectionText}>{objectDescription(selectedObject.slug)}</Text>
                      {selected && selectedObject.growthStages > 1 ? (
                        <Text style={styles.growth}>
                          {t("growth", {
                            stage: growthStage(selected, selectedObject, new Date()) + 1,
                            total: selectedObject.growthStages,
                          })}
                        </Text>
                      ) : null}
                    </View>
                    <Pressable
                      accessibilityRole="button"
                      accessibilityLabel={tGifts("close")}
                      onPress={closeCard}
                      style={styles.close}
                    >
                      <Ionicons name="close" size={22} color={colors.muted} />
                    </Pressable>
                  </View>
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
                        onPress={() => setPlacing({ kind: "move", itemId: selected.id })}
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
                  ) : (snapshot.inventory[selectedObject.slug] ?? 0) > 0 ? (
                    <View style={styles.actions}>
                      <Action
                        icon="leaf-outline"
                        label={t("place")}
                        onPress={() => {
                          setViewedSlug(null);
                          setPlacing({ kind: "new", objectSlug: selectedObject.slug });
                        }}
                      />
                    </View>
                  ) : null}
                  {advantage && advantages ? (
                    <ObjectAdvantage
                      key={`${advantage.id}:${selectedObject.slug}`}
                      advantage={advantage}
                      data={advantages}
                      offline={bloom.status !== "ready"}
                      onChanged={bloom.refreshAdvantages}
                    />
                  ) : null}
                </Card>
              ) : null}

              <Text style={styles.sectionLabel}>{t("inventory")}</Text>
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
                      onPress={() => setFilter(value)}
                      style={[styles.filter, filter === value && styles.filterActive]}
                    >
                      <Text style={[styles.filterText, filter === value && styles.filterTextActive]}>
                        {tGifts(`filter_${value}`)}
                      </Text>
                    </Pressable>
                  ))}
                </ScrollView>
              ) : null}
              {entries.length ? (
                <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.inventory}>
                  {entries.map(({ slug, quantity, place }) => {
                    const object = GARDEN_OBJECTS_BY_SLUG.get(slug);
                    if (!object) return null;
                    const active = placing?.kind === "new" && placing.objectSlug === slug;
                    const own = advantageOf(advantages, slug);
                    return (
                      <View key={slug} style={[styles.inventoryItem, active && styles.inventoryActive]}>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={
                            place === "stock"
                              ? t("inStock", {
                                  name: objectName(slug),
                                  count: quantity,
                                  action: object.kind === "seed" ? t("plant") : t("place"),
                                })
                              : tGifts("info", { name: objectName(slug) })
                          }
                          onPress={() => {
                            if (place !== "stock") return view(slug);
                            closeCard();
                            setPlacing(active ? null : { kind: "new", objectSlug: slug });
                          }}
                          style={styles.inventoryMain}
                        >
                          <Text style={[styles.inventoryRarity, { color: RARITY_COLORS[object.rarity] }]}>
                            {rarityLabel(object.rarity)}
                          </Text>
                          <Text style={styles.inventoryName}>{objectName(slug)}</Text>
                          <Text style={styles.inventoryMeta}>
                            {place === "stock"
                              ? `× ${quantity} · ${object.kind === "seed" ? t("plant") : t("place")}`
                              : place === "garden"
                                ? tGifts("placed")
                                : tGifts("toUnlock")}
                          </Text>
                        </Pressable>
                        <Pressable
                          accessibilityRole="button"
                          accessibilityLabel={tGifts("info", { name: objectName(slug) })}
                          onPress={() => view(slug)}
                          style={styles.info}
                        >
                          <Ionicons
                            name={own ? "star" : "information-circle-outline"}
                            size={own ? 16 : 20}
                            color={own ? "#C9A84C" : colors.muted}
                          />
                        </Pressable>
                      </View>
                    );
                  })}
                </ScrollView>
              ) : (
                <Card>
                  <Text style={styles.noticeText}>
                    {filter === "all" ? t("inventoryEmpty") : tGifts("filterEmpty")}
                  </Text>
                </Card>
              )}
              {advantages && (advantages.enabled || advantages.advantages.length || advantages.older.length) ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={() => router.push("/gifts" as Href)}
                  style={styles.wallet}
                >
                  <Ionicons name="star" size={16} color="#C9A84C" />
                  <Text style={styles.walletText}>{tGifts("walletLink")}</Text>
                  {advantages.enabled ? (
                    <Text style={styles.walletValue}>{tGifts("pointsValue", { points: advantages.balance })}</Text>
                  ) : null}
                </Pressable>
              ) : null}

              <Text style={styles.sectionLabel}>{t("zones")}</Text>
              <Card>
                {ZONES.map((zone) => {
                  const open = snapshot.garden.unlockedZones.includes(zone.id);
                  return (
                    <View key={zone.id} style={styles.zoneRow}>
                      <Ionicons
                        name={open ? "lock-open-outline" : "lock-closed-outline"}
                        size={17}
                        color={open ? colors.teal : colors.muted}
                      />
                      <Text style={styles.zoneName}>{zoneName(zone.id)}</Text>
                      <Text style={styles.zoneMeta}>
                        {open ? t("zoneOpen") : t("zoneOpensAfter", { count: zone.unlockAtMissions })}
                      </Text>
                    </View>
                  );
                })}
              </Card>
            </>
          )}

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
        </ScrollView>
      </SafeAreaView>
    </Page>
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
        <View style={styles.selectionCopy}>
          <Text style={styles.linkTitle}>{title}</Text>
          <Text style={styles.linkText}>{text}</Text>
        </View>
        <Ionicons name="chevron-forward" style={FLIP} size={18} color={colors.muted} />
      </Card>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1 },
  content: { padding: 20, paddingBottom: 40 },
  // Above the page, for the flights of the mascot.
  header: { zIndex: 10, flexDirection: "row", alignItems: "flex-start", gap: 10 },
  headerCopy: { flex: 1 },
  title: { marginTop: 8, color: colors.ink, fontSize: 29, lineHeight: 35, fontWeight: "900" },
  accent: { color: colors.roseDeep },
  subtitle: { marginTop: 8, marginBottom: 16, color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  notice: { flexDirection: "row", gap: 10, alignItems: "flex-start" },
  noticeText: { flex: 1, color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
  loading: { padding: 30, alignItems: "center", gap: 10 },
  offline: {
    marginBottom: 12,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.warningSoft,
    flexDirection: "row",
    gap: 8,
    alignItems: "center",
  },
  offlineText: { flex: 1, color: colors.ink, fontSize: 13, lineHeight: 18 },
  message: { marginVertical: 8, color: colors.teal, fontSize: 13, fontWeight: "800" },
  stats: { flexDirection: "row", gap: 8, marginBottom: 12 },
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
  placingBanner: {
    marginBottom: 10,
    padding: 12,
    borderRadius: 14,
    backgroundColor: colors.roseSoft,
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  placingText: { flex: 1, color: colors.ink, fontSize: 13, fontWeight: "700" },
  cancel: { color: colors.teal, fontSize: 13, fontWeight: "900" },
  selection: { marginTop: 12 },
  selectionHeader: { flexDirection: "row", gap: 10 },
  selectionCopy: { flex: 1 },
  rarity: { fontSize: 13, fontWeight: "900", letterSpacing: 0.4, textTransform: "uppercase" },
  selectionTitle: { marginTop: 3, color: colors.ink, fontSize: 18, fontWeight: "900" },
  selectionText: { marginTop: 4, color: colors.inkSoft, fontSize: 14, lineHeight: 20 },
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
  sectionLabel: {
    marginTop: 22,
    marginBottom: 9,
    color: colors.muted,
    fontSize: 13,
    fontWeight: "900",
    letterSpacing: 1,
  },
  inventory: { gap: 8, paddingEnd: 8 },
  close: { width: 44, height: 44, marginTop: -8, marginEnd: -8, alignItems: "center", justifyContent: "center" },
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
  inventoryMain: { flex: 1 },
  info: { alignSelf: "flex-end", width: 44, height: 36, alignItems: "flex-end", justifyContent: "flex-end" },
  wallet: { minHeight: 48, marginTop: 10, flexDirection: "row", alignItems: "center", gap: 8 },
  walletText: { flex: 1, color: colors.teal, fontSize: 15, fontWeight: "900" },
  walletValue: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  inventoryItem: {
    width: 142,
    padding: 12,
    borderRadius: 16,
    backgroundColor: colors.paper,
    borderWidth: 1,
    borderColor: colors.border,
  },
  inventoryActive: { borderColor: colors.teal, borderWidth: 2, backgroundColor: colors.tealMist },
  inventoryRarity: { fontSize: 12, fontWeight: "900", textTransform: "uppercase" },
  inventoryName: { marginTop: 4, color: colors.ink, fontSize: 14, fontWeight: "900" },
  inventoryMeta: { marginTop: 4, color: colors.inkSoft, fontSize: 13 },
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
});
