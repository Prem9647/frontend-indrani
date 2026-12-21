import { useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, useWindowDimensions } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { Screen, Card, LoadingIndicator, ErrorBanner } from "../../components/ui";
import { useAsync } from "../../lib/useAsync";
import { reportsApi } from "../../api/reports.api";
import { menuItemsApi } from "../../api/menuItems.api";
import { WIDE_BREAKPOINT } from "../../navigation/AdminShell";

function getBarColor(index, total) {
  if (index === total - 1) return "#b84708";
  if (index >= total - 2) return "#e87a24";
  return "#f5b076";
}

export function ItemAnalyticsScreen() {
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_BREAKPOINT;
  const isMobile = width < 640;
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [period, setPeriod] = useState("daily");

  const { data: menuData, loading: menuLoading, error: menuError } = useAsync(async () => {
    const res = await menuItemsApi.list();
    return res.data;
  }, []);

  const menuItems = menuData || [];

  const { data: popularData } = useAsync(async () => {
    const res = await reportsApi.popularItems(1);
    return res.data;
  }, []);

  const mostOrderedItem = popularData?.[0];

  const { data: trendData, loading: trendLoading, error: trendError } = useAsync(async () => {
    if (!selectedItemId) return [];
    const res = await reportsApi.itemSales(selectedItemId, period);
    return res.data;
  }, [selectedItemId, period]);

  const maxSales = useMemo(() => {
    if (!trendData || trendData.length === 0) return 1;
    return Math.max(1, ...trendData.map((d) => d.totalQuantity));
  }, [trendData]);

  const selectedItemName = useMemo(() => {
    return menuItems.find((m) => m._id === selectedItemId)?.name ?? "Select an item";
  }, [menuItems, selectedItemId]);

  return (
    <Screen className="bg-[#fdf4eb]">
      {/* Hero Header Banner */}
      <View
        className="rounded-2xl overflow-hidden mb-5 px-5 py-4 relative"
        style={{
          backgroundColor: "#fff9f3",
          borderWidth: 1,
          borderColor: "#f0d9c5",
        }}
      >
        <View
          pointerEvents="none"
          style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: isMobile ? 140 : 260, opacity: 0.9 }}
        >
          <Svg width="100%" height="100%" viewBox="0 0 260 96" preserveAspectRatio="none">
            <Path d="M40 0 C95 38, 165 74, 260 24 L260 96 L0 96 C80 86, 130 52, 40 0 Z" fill="#fae5d2" />
            <Path d="M110 0 C165 42, 210 58, 260 16 L260 96 L100 96 C168 78, 190 42, 110 0 Z" fill="#e86f1f" opacity={0.2} />
          </Svg>
        </View>
        <View style={{ zIndex: 2 }}>
          <Text className={`${isMobile ? "text-xl" : "text-2xl"} font-extrabold`} style={{ color: "#2b1409" }}>
            Item Analytics
          </Text>
          <Text className="text-sm mt-1" style={{ color: "#7a533e" }}>
            Track day-wise and month-wise sales for specific items.
          </Text>
        </View>
      </View>

      {mostOrderedItem && (
        <Card className={`${isWide ? "mb-5" : "mb-4"} rounded-2xl relative overflow-hidden border-[#f0d9c5]`} style={{ backgroundColor: "#fff9f3" }}>
          <View
            pointerEvents="none"
            style={{ position: "absolute", right: 0, bottom: 0, width: 140, height: 52, opacity: 0.16 }}
          >
            <Svg width="100%" height="100%" viewBox="0 0 140 52" preserveAspectRatio="none">
              <Path d="M0 44 C45 24, 90 46, 140 12 L140 52 L0 52 Z" fill="#e86f1f" />
            </Svg>
          </View>
          <View className={`flex-row items-center ${isWide ? "gap-4 p-1" : "gap-3"}`} style={{ zIndex: 2 }}>
            <View
              className={`${isWide ? "w-12 h-12" : "w-10 h-10"} rounded-full items-center justify-center`}
              style={{ backgroundColor: "#e86f1f" }}
            >
              <Ionicons name="trophy-outline" size={isWide ? 22 : 18} color="#ffffff" />
            </View>
            <View className="flex-1">
              <Text className="text-[11px] font-bold uppercase tracking-widest" style={{ color: "#c75410" }}>
                Most Ordered All-Time
              </Text>
              <Text className={`${isWide ? "text-xl" : "text-base"} font-extrabold mt-0.5`} style={{ color: "#2b1409" }}>
                {mostOrderedItem.name}
              </Text>
              <Text className="text-xs font-medium mt-0.5" style={{ color: "#7a533e" }}>
                {mostOrderedItem.totalQuantity} total orders
              </Text>
            </View>
          </View>
        </Card>
      )}

      {menuLoading ? <LoadingIndicator /> : null}
      <ErrorBanner message={menuError} />

      <View className={isWide ? "flex-row gap-5" : "gap-4"}>
        <View style={isWide ? { flex: 1, minWidth: 260 } : undefined}>
          <Card className={`!p-0 rounded-2xl overflow-hidden border-[#f0d9c5] ${isWide ? "h-[600px]" : "max-h-[260px]"}`}>
            <View className={`${isWide ? "p-4" : "px-4 py-3"} border-b`} style={{ backgroundColor: "#fdf4eb", borderBottomColor: "#f2e2d4" }}>
              <Text className="text-base font-bold" style={{ color: "#2b1409" }}>Menu Items</Text>
              <Text className="text-xs mt-0.5" style={{ color: "#8c634d" }}>Select an item to view its trend</Text>
            </View>
            <ScrollView nestedScrollEnabled>
              {menuItems.map((item) => {
                const isSelected = selectedItemId === item._id;
                return (
                  <Pressable
                    key={item._id}
                    onPress={() => setSelectedItemId(item._id)}
                    className="px-4 py-3 border-b flex-row items-center justify-between"
                    style={{
                      backgroundColor: isSelected ? "#fde9d7" : "#ffffff",
                      borderBottomColor: "#f6ebe1",
                    }}
                  >
                    <Text
                      className="flex-1 pr-2 text-sm font-semibold"
                      style={{ color: isSelected ? "#8a2e00" : "#4a2411" }}
                    >
                      {item.name}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color={isSelected ? "#e86f1f" : "#c9b2a1"}
                    />
                  </Pressable>
                );
              })}
            </ScrollView>
          </Card>
        </View>

        <View style={isWide ? { flex: 2, minWidth: 400 } : undefined}>
          <Card className={`rounded-2xl relative overflow-hidden border-[#f0d9c5] ${isWide ? "h-[600px] p-5" : "min-h-[320px] p-4"}`}>
            <View
              pointerEvents="none"
              style={{ position: "absolute", right: 0, bottom: 0, width: 180, height: 70, opacity: 0.14 }}
            >
              <Svg width="100%" height="100%" viewBox="0 0 180 70" preserveAspectRatio="none">
                <Path d="M0 58 C55 34, 120 64, 180 20 L180 70 L0 70 Z" fill="#e86f1f" />
              </Svg>
            </View>
            {!selectedItemId ? (
              <View className="flex-1 items-center justify-center py-8" style={{ zIndex: 2 }}>
                <View className="w-16 h-16 rounded-full items-center justify-center mb-3" style={{ backgroundColor: "#fde9d7" }}>
                  <Ionicons name="analytics-outline" size={isWide ? 32 : 28} color="#e86f1f" />
                </View>
                <Text className="text-center text-sm font-medium px-4" style={{ color: "#7a533e" }}>
                  Select an item from the list to see its sales history.
                </Text>
              </View>
            ) : (
              <View className="flex-1" style={{ zIndex: 2 }}>
                <View className="flex-row flex-wrap items-center justify-between gap-3 mb-4">
                  <View className="flex-1 min-w-[150px]">
                    <Text className={`${isWide ? "text-xl" : "text-lg"} font-extrabold`} style={{ color: "#2b1409" }}>
                      {selectedItemName}
                    </Text>
                    <Text className="text-xs mt-0.5" style={{ color: "#8c634d" }}>Sales Trend</Text>
                  </View>
                  <View className="flex-row rounded-full p-1 self-start" style={{ backgroundColor: "#f7e6d7" }}>
                    {["daily", "monthly"].map((p) => {
                      const isActive = period === p;
                      return (
                        <Pressable
                          key={p}
                          onPress={() => setPeriod(p)}
                          style={[
                            { paddingHorizontal: isWide ? 14 : 10, paddingVertical: 6, borderRadius: 999 },
                            isActive ? { backgroundColor: "#3b1c0e" } : { backgroundColor: "transparent" },
                          ]}
                        >
                          <Text
                            style={[
                              { fontSize: 12, fontWeight: "700" },
                              isActive ? { color: "#ffffff" } : { color: "#6b432e" },
                            ]}
                          >
                            {p === "daily" ? "Day-wise" : "Month-wise"}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                {trendLoading ? <LoadingIndicator /> : null}
                <ErrorBanner message={trendError} />

                {!trendLoading && !trendError && trendData && trendData.length === 0 ? (
                  <View className="flex-1 items-center justify-center py-8">
                    <Text className="text-sm text-center" style={{ color: "#8c634d" }}>No sales recorded in this period.</Text>
                  </View>
                ) : null}

                {!trendLoading && !trendError && trendData && trendData.length > 0 ? (
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} className="mt-2">
                    <View className={`flex-row items-end gap-3 px-2 ${isWide ? "h-[400px]" : "h-[240px]"}`}>
                      {trendData.map((d, i) => {
                        const maxBarHeight = isWide ? 300 : 170;
                        const barHeight = Math.max(10, Math.round((d.totalQuantity / maxSales) * maxBarHeight));
                        let dateLabel = d.date;
                        if (d.date) {
                          const parts = String(d.date).split("-");
                          if (parts.length === 3) {
                            dateLabel = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2])).toLocaleDateString(undefined, { month: "short", day: "numeric" });
                          } else if (parts.length === 2) {
                            dateLabel = new Date(Number(parts[0]), Number(parts[1]) - 1, 1).toLocaleDateString(undefined, { month: "short", year: "2-digit" });
                          }
                        }
                        return (
                          <View key={d.date || i} className="items-center justify-end" style={{ width: 52, height: "100%" }}>
                            <Text className="text-[10px] font-bold mb-1" style={{ color: "#2b1409" }}>{d.totalQuantity}</Text>
                            <View
                              style={{
                                height: barHeight,
                                width: 34,
                                borderTopLeftRadius: 6,
                                borderTopRightRadius: 6,
                                backgroundColor: getBarColor(i, trendData.length),
                              }}
                            />
                            <Text className="text-[10px] font-medium mt-2 text-center" style={{ width: 60, color: "#7a533e" }}>
                              {dateLabel}
                            </Text>
                          </View>
                        );
                      })}
                    </View>
                  </ScrollView>
                ) : null}
              </View>
            )}
          </Card>
        </View>
      </View>
    </Screen>
  );
}
