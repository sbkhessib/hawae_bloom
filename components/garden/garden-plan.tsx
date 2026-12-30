import { Ionicons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { GARDEN_OBJECTS_BY_SLUG } from "@/shared/catalog";
import { GRID_SIZE, zoneAt, type GardenState } from "@/shared/garden/engine";
import type { ObjectKind } from "@/shared/types";
import { colors } from "@/src/theme/colors";
import { objectName, zoneName } from "@/src/i18n/texts/catalog";
import type { Advantage } from "@/src/lib/gifts";
import { tGifts } from "@/src/i18n/texts/gifts";
import { tGarden as t } from "@/src/i18n/texts/garden";

/**
 * 2D plan of the garden: the fallback when 3D is unavailable (and an
 * accessible alternative). Same state and same actions as the 3D view.
 */
const ICONS: Record<ObjectKind, keyof typeof Ionicons.glyphMap> = {
  seed: "ellipse",
  flower: "flower",
  plant: "leaf",
  tree: "leaf-outline",
  animal: "paw",
  decoration: "sparkles",
  fountain: "water",
  structure: "home",
  special: "star",
};

export function GardenPlan({
  garden,
  selectedItemId,
  placing,
  onSelectItem,
  onSelectCell,
  preview = false,
  badges,
}: {
  badges?: ReadonlyMap<string, Advantage["badge"]>;
  /** Read-only thumbnail (inside another button): cells are not buttons. */
  preview?: boolean;
  garden: GardenState;
  selectedItemId: string | null;
  placing: boolean;
  onSelectItem: (itemId: string) => void;
  onSelectCell: (x: number, z: number) => void;
}) {
  const byCell = new Map(garden.items.map((item) => [`${item.x}:${item.z}`, item]));
  return (
    <View accessibilityLabel={t("planLabel")} style={styles.grid}>
      {Array.from({ length: GRID_SIZE }, (_, z) => (
        <View key={z} style={styles.row}>
          {Array.from({ length: GRID_SIZE }, (_, x) => {
            const zone = zoneAt(x, z);
            const open = zone ? garden.unlockedZones.includes(zone.id) : false;
            const item = byCell.get(`${x}:${z}`);
            const object = item ? GARDEN_OBJECTS_BY_SLUG.get(item.objectSlug) : undefined;
            const selectable = Boolean(item) || (placing && open);
            const label =
              item && object
                ? t("cellItem", { name: objectName(object.slug), x: x + 1, z: z + 1 })
                : open
                  ? zone
                    ? t("cellFreeZone", { x: x + 1, z: z + 1, zone: zoneName(zone.id) })
                    : t("cellFree", { x: x + 1, z: z + 1 })
                  : zone
                    ? t("cellLockedZone", { zone: zoneName(zone.id) })
                    : t("cellLocked");
            const cellStyle = [
              styles.cell,
              !open && styles.locked,
              zone?.id === "pond" && open && styles.water,
              placing && open && !item && styles.placeable,
              item?.id === selectedItemId && styles.selected,
            ];
            const icon = object ? (
              <Ionicons
                name={ICONS[object.kind]}
                size={13}
                color={
                  object.shape.type === "flower"
                    ? object.shape.petalColor === "#FFFFFF"
                      ? colors.teal
                      : object.shape.petalColor
                    : colors.teal
                }
              />
            ) : null;
            const badge = item && badges?.has(item.objectSlug) ? <View style={styles.badge} /> : null;
            if (preview)
              return (
                <View key={x} style={cellStyle}>
                  {icon}
                </View>
              );
            return (
              <Pressable
                key={x}
                accessibilityRole="button"
                accessibilityLabel={badge ? `${label}, ${tGifts("filter_partner")}` : label}
                accessibilityState={{ selected: item?.id === selectedItemId, disabled: !selectable }}
                disabled={!selectable}
                onPress={() => (item ? onSelectItem(item.id) : onSelectCell(x, z))}
                style={cellStyle}
              >
                {icon}
                {badge}
              </Pressable>
            );
          })}
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { alignSelf: "center", padding: 6, borderRadius: 18, backgroundColor: "#B9A58A" },
  row: { flexDirection: "row" },
  cell: {
    width: 24,
    height: 24,
    margin: 1,
    borderRadius: 5,
    backgroundColor: "#D3E5D2",
    alignItems: "center",
    justifyContent: "center",
  },
  locked: { backgroundColor: "#E4E8E5", opacity: 0.7 },
  water: { backgroundColor: "#BFE2DC" },
  placeable: { backgroundColor: "#F4D6DA" },
  selected: { borderWidth: 2, borderColor: "#C9A84C" },
  badge: { position: "absolute", top: 1, end: 1, width: 7, height: 7, borderRadius: 4, backgroundColor: "#C9A84C" },
});
