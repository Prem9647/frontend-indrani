import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, FlatList, ScrollView, useWindowDimensions } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useKitchenQueue } from "./useKitchenQueue";
import { getSoundEnabled, setSoundEnabled, testKitchenAudio } from "../../lib/kitchenAudio";


const DINING_ACCENT = {
  headerBg: "#1e3a5f",
  border: "#1e40af",
  titleColor: "#93c5fd",
  badgeBg: "#1d4ed8",
  badgeText: "#eff6ff",
};

const PARCEL_ACCENT = {
  headerBg: "#3b1a00",
  border: "#92400e",
  titleColor: "#fcd34d",
  badgeBg: "#b45309",
  badgeText: "#fffbeb",
};

// Public, unauthenticated, no interaction — a live FIFO queue meant to run
// unattended on a kitchen screen for a whole shift. Split into Dining and
// Parcel columns so the kitchen team can instantly tell which items go to
// the table vs the takeaway counter.
export function KitchenDisplayScreen({ navigation }) {
  const { orders, connected, loading } = useKitchenQueue();
  const { width } = useWindowDimensions();
  const [soundOn, setSoundOn] = useState(() => getSoundEnabled());
  const [mobileTab, setMobileTab] = useState("all");
  const [now, setNow] = useState(Date.now());
  const isWide = width >= 700;

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 5000);
    return () => clearInterval(interval);
  }, []);

  // Separate orders into dining and parcel
  const { diningItems, parcelItems } = useMemo(() => {
    const toItems = (orderList) =>
      orderList
        .flatMap((order) => {
          const activeItems = order.items.filter((item) => item.status !== "cancelled");
          const allActiveDelivered =
            activeItems.length > 0 && activeItems.every((item) => item.status === "delivered");
          if (allActiveDelivered) return [];
          return order.items
            .filter((item) => item.status !== "delivered")
            .map((item) => ({
              ...item,
              orderId: order.orderId,
              orderNumber: order.orderNumber,
              orderedAt: item.orderedAt || item.createdAt || order.orderedAt,
              tableNumber: order.tableNumber,
            }));
        })
        .sort((a, b) => new Date(a.orderedAt) - new Date(b.orderedAt));

    const dining = orders.filter((o) => o.tableNumber !== "parcel");
    const parcel = orders.filter((o) => o.tableNumber === "parcel");

    return { diningItems: toItems(dining), parcelItems: toItems(parcel) };
  }, [orders]);

  const renderSectionHeader = ({ title, items, accent, icon }) => (
    <View
      style={{
        flexDirection: "row",
        alignItems: "center",
        gap: 8,
        paddingHorizontal: isWide ? 16 : 14,
        paddingVertical: isWide ? 12 : 10,
        backgroundColor: accent.headerBg,
        borderBottomWidth: 1,
        borderBottomColor: accent.border,
      }}
    >
      <Text style={{ fontSize: isWide ? 18 : 16 }}>{icon}</Text>
      <Text style={{ color: accent.titleColor, fontWeight: "700", fontSize: isWide ? 15 : 14, flex: 1 }}>
        {title}
      </Text>
      <View
        style={{
          backgroundColor: accent.badgeBg,
          paddingHorizontal: 10,
          paddingVertical: 3,
          borderRadius: 20,
        }}
      >
        <Text style={{ color: accent.badgeText, fontWeight: "700", fontSize: 12 }}>
          {items.length} item{items.length === 1 ? "" : "s"}
        </Text>
      </View>
    </View>
  );

  const renderColumn = ({ title, items, accent, icon }) => (
    <View style={{ flex: 1, minWidth: 0 }}>
      {renderSectionHeader({ title, items, accent, icon })}

      {/* Item list */}
      {items.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", paddingVertical: 40 }}>
          <Text style={{ color: "#6b7280", fontSize: 14, textAlign: "center" }}>
            All clear — no items waiting.
          </Text>
        </View>
      ) : (
        <FlatList
          data={items}
          keyExtractor={(item) => `${item.orderId}-${item.itemId}`}
          contentContainerStyle={{ padding: isWide ? 12 : 10, gap: 10 }}
          renderItem={({ item }) => (
            <KitchenItemCard item={item} accent={accent} now={now} compact={!isWide} />
          )}
        />
      )}
    </View>
  );

  const renderMobileSection = ({ title, items, accent, icon }) => (
    <View>
      {renderSectionHeader({ title, items, accent, icon })}
      {items.length === 0 ? (
        <View style={{ alignItems: "center", justifyContent: "center", paddingVertical: 20, paddingHorizontal: 14 }}>
          <Text style={{ color: "#6b7280", fontSize: 13, textAlign: "center" }}>
            All clear — no items waiting.
          </Text>
        </View>
      ) : (
        <View style={{ padding: 10, gap: 10 }}>
          {items.map((item) => (
            <KitchenItemCard
              key={`${item.orderId}-${item.itemId}`}
              item={item}
              accent={accent}
              now={now}
              compact
            />
          ))}
        </View>
      )}
    </View>
  );

  const liveIndicator = (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 6, marginLeft: isWide ? 4 : 0 }}>
      <View
        style={{
          width: 10,
          height: 10,
          borderRadius: 5,
          backgroundColor: connected ? "#22c55e" : "#ef4444",
        }}
      />
      <Text style={{ color: "#9ca3af", fontSize: isWide ? 13 : 12 }}>
        {connected ? "Live" : "Reconnecting…"}
      </Text>
    </View>
  );

  const soundButtons = (
    <>
      <Pressable
        onPress={() => {
          testKitchenAudio();
        }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          backgroundColor: "#1f2937",
          borderWidth: 1,
          borderColor: "#374151",
          paddingHorizontal: 10,
          paddingVertical: isWide ? 5 : 7,
          borderRadius: 8,
          ...(isWide ? {} : { flexGrow: 1 }),
        }}
      >
        <Text style={{ fontSize: 13 }}>🔔</Text>
        <Text style={{ color: "#d1d5db", fontSize: 12, fontWeight: "600" }} numberOfLines={1}>
          குரல் சோதனை (Test)
        </Text>
      </Pressable>

      <Pressable
        onPress={() => {
          const next = !soundOn;
          setSoundOn(next);
          setSoundEnabled(next);
          if (next) {
            testKitchenAudio();
          }
        }}
        style={{
          flexDirection: "row",
          alignItems: "center",
          justifyContent: "center",
          gap: 5,
          backgroundColor: soundOn ? "#064e3b" : "#450a0a",
          borderWidth: 1,
          borderColor: soundOn ? "#059669" : "#dc2626",
          paddingHorizontal: 10,
          paddingVertical: isWide ? 5 : 7,
          borderRadius: 8,
          ...(isWide ? {} : { flexGrow: 1 }),
        }}
      >
        <Text style={{ fontSize: 13 }}>{soundOn ? "🔊" : "🔇"}</Text>
        <Text style={{ color: soundOn ? "#6ee7b7" : "#fca5a5", fontSize: 12, fontWeight: "600" }} numberOfLines={1}>
          {soundOn ? "குரல் ஆன் (ON)" : "மியூட் (Muted)"}
        </Text>
      </Pressable>
    </>
  );

  const mobileTabs = [
    { key: "all", label: `All (${diningItems.length + parcelItems.length})`, activeBg: "#374151", activeText: "#f9fafb" },
    { key: "dining", label: `🍽️ Dining (${diningItems.length})`, activeBg: "#1d4ed8", activeText: "#eff6ff" },
    { key: "parcel", label: `📦 Parcel (${parcelItems.length})`, activeBg: "#b45309", activeText: "#fffbeb" },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: "#111827" }}>
      {/* Top bar */}
      <View
        style={{
          paddingHorizontal: isWide ? 20 : 14,
          paddingVertical: 10,
          borderBottomWidth: 1,
          borderBottomColor: "#1f2937",
          gap: isWide ? 0 : 10,
        }}
      >
        <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
          <View style={{ flexDirection: "row", alignItems: "center", gap: isWide ? 12 : 10, flex: 1, minWidth: 0 }}>
            {navigation.canGoBack() ? (
              <Pressable onPress={navigation.goBack} hitSlop={8}>
                <Text style={{ color: "#9ca3af", fontSize: 14 }}>← Exit</Text>
              </Pressable>
            ) : null}
            <Text style={{ color: "#fff", fontSize: isWide ? 20 : 17, fontWeight: "600" }} numberOfLines={1}>
              🍳 Kitchen Display
            </Text>
          </View>

          {isWide ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              {soundButtons}
              {liveIndicator}
            </View>
          ) : (
            liveIndicator
          )}
        </View>

        {!isWide && (
          <View style={{ flexDirection: "row", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            {soundButtons}
          </View>
        )}
      </View>

      {/* Mobile section filter */}
      {!isWide && (
        <View
          style={{
            flexDirection: "row",
            paddingHorizontal: 10,
            paddingVertical: 8,
            gap: 6,
            backgroundColor: "#0f172a",
            borderBottomWidth: 1,
            borderBottomColor: "#1f2937",
          }}
        >
          {mobileTabs.map((tab) => {
            const active = mobileTab === tab.key;
            return (
              <Pressable
                key={tab.key}
                onPress={() => setMobileTab(tab.key)}
                style={{
                  flex: 1,
                  paddingVertical: 7,
                  paddingHorizontal: 8,
                  borderRadius: 8,
                  alignItems: "center",
                  backgroundColor: active ? tab.activeBg : "#1f2937",
                  borderWidth: 1,
                  borderColor: active ? "transparent" : "#374151",
                }}
              >
                <Text
                  style={{
                    color: active ? tab.activeText : "#9ca3af",
                    fontSize: 12,
                    fontWeight: "700",
                  }}
                  numberOfLines={1}
                >
                  {tab.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}

      {/* Queue content */}
      {loading && diningItems.length === 0 && parcelItems.length === 0 ? (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: "#6b7280", fontSize: 16 }}>Loading orders…</Text>
        </View>
      ) : isWide ? (
        <View style={{ flex: 1, flexDirection: "row" }}>
          {/* Dining Column */}
          {renderColumn({
            title: "Dining",
            items: diningItems,
            icon: "🍽️",
            accent: DINING_ACCENT,
          })}

          {/* Divider */}
          <View style={{ width: 2, backgroundColor: "#374151" }} />

          {/* Parcel Column */}
          {renderColumn({
            title: "Parcel / Takeaway",
            items: parcelItems,
            icon: "📦",
            accent: PARCEL_ACCENT,
          })}
        </View>
      ) : mobileTab === "all" ? (
        <ScrollView style={{ flex: 1 }} contentContainerStyle={{ paddingBottom: 20 }}>
          {renderMobileSection({
            title: "Dining",
            items: diningItems,
            icon: "🍽️",
            accent: DINING_ACCENT,
          })}
          {renderMobileSection({
            title: "Parcel / Takeaway",
            items: parcelItems,
            icon: "📦",
            accent: PARCEL_ACCENT,
          })}
        </ScrollView>
      ) : mobileTab === "dining" ? (
        renderColumn({
          title: "Dining",
          items: diningItems,
          icon: "🍽️",
          accent: DINING_ACCENT,
        })
      ) : (
        renderColumn({
          title: "Parcel / Takeaway",
          items: parcelItems,
          icon: "📦",
          accent: PARCEL_ACCENT,
        })
      )}
    </SafeAreaView>
  );
}

function KitchenItemCard({ item, accent, now, compact = false }) {
  const cancelled = item.status === "cancelled";

  const currentTime = now || Date.now();
  const timeSinceMins = item.orderedAt
    ? Math.max(0, Math.floor((currentTime - new Date(item.orderedAt).getTime()) / 60000))
    : null;

  const urgencyColor =
    timeSinceMins === null
      ? "#6b7280"
      : timeSinceMins >= 15
      ? "#ef4444"
      : timeSinceMins >= 8
      ? "#f59e0b"
      : "#22c55e";

  return (
    <View
      style={{
        backgroundColor: "#1f2937",
        borderRadius: 12,
        padding: compact ? 12 : 14,
        borderWidth: 1,
        borderColor: cancelled ? "#374151" : accent.border,
        flexDirection: "row",
        alignItems: "center",
        justifyContent: "space-between",
        opacity: cancelled ? 0.5 : 1,
      }}
    >
      <View style={{ flex: 1, paddingRight: 10, minWidth: 0 }}>
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          {/* Urgency dot */}
          {!cancelled && (
            <View
              style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: urgencyColor, flexShrink: 0 }}
            />
          )}
          <Text
            style={{
              color: cancelled ? "#6b7280" : "#f9fafb",
              fontSize: compact ? 18 : 22,
              fontWeight: "700",
              textDecorationLine: cancelled ? "line-through" : "none",
              flex: 1,
            }}
          >
            {item.name}{" "}
            <Text style={{ color: cancelled ? "#4b5563" : "#9ca3af", fontSize: compact ? 16 : 20, fontWeight: "600" }}>
              ×{item.quantity}
            </Text>
          </Text>
        </View>
      </View>

      {/* Right side */}
      {cancelled ? (
        <View
          style={{
            paddingHorizontal: compact ? 8 : 10,
            paddingVertical: 4,
            borderRadius: 20,
            backgroundColor: "#450a0a",
            flexShrink: 0,
          }}
        >
          <Text style={{ color: "#f87171", fontSize: compact ? 11 : 12, fontWeight: "700" }}>Cancelled</Text>
        </View>
      ) : (
        <View style={{ alignItems: "flex-end", gap: 2, flexShrink: 0 }}>
          <Text style={{ color: urgencyColor, fontSize: 13, fontWeight: "700" }}>
            {timeSinceMins === 0 ? "just now" : `${timeSinceMins}m`}
          </Text>
          <Text style={{ color: "#4b5563", fontSize: 10 }}>waiting</Text>
        </View>
      )}
    </View>
  );
}
