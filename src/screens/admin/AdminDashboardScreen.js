import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, Platform, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { io } from "socket.io-client";
import Svg, { Path, Line, G, Circle } from "react-native-svg";
import { Screen, Card, LoadingIndicator, ErrorBanner, Badge, toast } from "../../components/ui";
import { useAuthStore } from "../../stores/authStore";
import { useAsync } from "../../lib/useAsync";
import { SOCKET_URL } from "../../lib/env";
import { tablesApi } from "../../api/tables.api";
import { usersApi } from "../../api/users.api";
import { menuItemsApi } from "../../api/menuItems.api";
import { ordersApi } from "../../api/orders.api";
import { reportsApi } from "../../api/reports.api";
import { getOrderStatusMeta } from "../../theme/status";
import { colors } from "../../theme/colors";

function sumSales(days) {
  return (days ?? []).reduce((total, day) => total + (day?.totalSales || 0), 0);
}

function formatMoney(value) {
  return `₹${(value ?? 0).toFixed(2)}`;
}

// Compact form for the trend chart's per-bar label, where full paise
// precision would overflow a 44px-wide column (e.g. ₹1.2k instead of
// ₹1,234.00).
function formatCompactMoney(value) {
  const v = value ?? 0;
  if (v >= 100000) return `₹${(v / 100000).toFixed(1)}L`;
  if (v >= 1000) return `₹${(v / 1000).toFixed(1)}k`;
  return `₹${Math.round(v)}`;
}

function formatTime(value) {
  return new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

function toCsv(orders) {
  const header = "Order Number,Customer,Table,Amount,Status,Ordered At";
  const rows = orders.map((o) =>
    [
      o.orderNumber,
      o.customerName ?? "",
      o.tableId?.tableNumber === "parcel" ? "Parcel" : (o.tableId?.tableNumber ?? ""),
      (o.finalAmount || o.totalAmount).toFixed(2),
      o.status,
      new Date(o.orderedAt).toISOString(),
    ].join(",")
  );
  return [header, ...rows].join("\n");
}

export function AdminDashboardScreen({ navigation }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const [chartPeriod, setChartPeriod] = useState("daily");
  const [liveConnected, setLiveConnected] = useState(false);

  const { data, loading, error, refetch } = useAsync(async () => {
    const [tables, users, menuItems, recentOrders, overview, dailySales, monthlySales, revenueExport, bestSellers, needsAttention] =
      await Promise.all([
        tablesApi.list(),
        usersApi.list(),
        menuItemsApi.list(),
        ordersApi.list({ limit: 0, todayOnly: true }),
        reportsApi.overview(),
        reportsApi.dailySales(),
        reportsApi.monthlySales(),
        reportsApi.revenueExport(),
        reportsApi.popularItems(2),
        reportsApi.leastOrderedItems(2),
      ]);
    return {
      tables: tables.data,
      users: users.data,
      menuItems: menuItems.data,
      recentOrders: recentOrders.data,
      overview: overview.data,
      dailySales: dailySales.data,
      monthlySales: monthlySales.data,
      revenueTrends: revenueExport.data,
      bestSellers: bestSellers.data,
      needsAttention: needsAttention.data,
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  useEffect(() => {
    if (!token) return undefined;
    const socket = io(SOCKET_URL, { auth: { channel: "dashboard", token } });
    const refresh = () => refetch();
    socket.on("connect", () => setLiveConnected(true));
    socket.on("disconnect", () => setLiveConnected(false));
    socket.on("table:status-changed", refresh);
    socket.on("order:created", refresh);
    socket.on("order:updated", refresh);
    socket.on("order:status-changed", refresh);
    socket.on("order:closed", refresh);
    return () => socket.disconnect();
  }, [token, refetch]);

  // Roll over automatically at local midnight so Today's Sales resets and
  // refreshes each new day even if left open overnight.
  useEffect(() => {
    let timerId;
    function scheduleMidnightRefresh() {
      const now = new Date();
      const nextMidnight = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 0, 0, 2);
      const delay = Math.max(1000, nextMidnight.getTime() - now.getTime());
      timerId = setTimeout(() => {
        refetch();
        scheduleMidnightRefresh();
      }, delay);
    }
    scheduleMidnightRefresh();
    return () => clearTimeout(timerId);
  }, [refetch]);

  const chartData = useMemo(() => {
    if (!data?.revenueTrends) return [];
    if (chartPeriod === "daily") {
      return (data.revenueTrends.daily ?? [])
        .slice(0, 14)
        .reverse()
        .map((row) => ({ date: row.date, totalSales: row.totalRevenue ?? 0 }));
    }
    return (data.revenueTrends.monthly ?? [])
      .slice(0, 12)
      .reverse()
      .map((row) => ({ date: row.month, totalSales: row.totalRevenue ?? 0 }));
  }, [data?.revenueTrends, chartPeriod]);

  const todayRecentOrders = useMemo(() => {
    const now = new Date();
    return (data?.recentOrders ?? []).filter((order) => {
      const d = new Date(order.orderedAt);
      return (
        d.getFullYear() === now.getFullYear() &&
        d.getMonth() === now.getMonth() &&
        d.getDate() === now.getDate()
      );
    });
  }, [data?.recentOrders]);

  function handleExport() {
    if (!todayRecentOrders.length) {
      toast.info("Export CSV", "No orders placed today to export.");
      return;
    }
    if (Platform.OS !== "web") {
      toast.info("Export CSV", "CSV export is available from the web dashboard.");
      return;
    }
    const csv = toCsv(todayRecentOrders);
    const blob = new Blob([csv], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "today-orders.csv";
    link.click();
    URL.revokeObjectURL(url);
    toast.success("CSV Exported", "Downloaded today-orders.csv");
  }

  if (loading && !data) {
    return (
      <Screen className="bg-[#fdf4eb]">
        <LoadingIndicator />
      </Screen>
    );
  }
  if (error && !data) {
    return (
      <Screen className="bg-[#fdf4eb]">
        <ErrorBanner message={error} />
      </Screen>
    );
  }

  const { tables, users, menuItems, overview, bestSellers, needsAttention } = data;
  const available = tables.filter((t) => t.status === "available").length;
  const activeMenuItems = menuItems.filter((m) => m.isAvailable).length;
  const staffOnDuty = users.filter((u) => u.isActive && u.role !== "admin").length;
  const greetingTime = new Date().getHours() < 12 ? "morning" : "afternoon";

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
        <View className="flex-row flex-wrap items-center justify-between gap-3" style={{ zIndex: 2 }}>
          <View className={isMobile ? "w-full" : "flex-1 min-w-[180px]"}>
            <Text className={`${isMobile ? "text-xl" : "text-2xl"} font-extrabold`} style={{ color: "#2b1409" }}>
              Admin Overview
            </Text>
            <Text className="text-sm mt-1" style={{ color: "#7a533e" }}>
              Good {greetingTime}, {user?.name?.split(" ")[0] ?? "Admin"}. Managing {tables.length} tables &amp; {staffOnDuty} active staff.
            </Text>
          </View>
          <View className="flex-row flex-wrap items-center gap-2">
            <View
              className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full"
              style={{ backgroundColor: liveConnected ? "#d1fae5" : "#f7e6d7" }}
            >
              <View
                className="w-1.5 h-1.5 rounded-full"
                style={{ backgroundColor: liveConnected ? colors.success[600] : "#8c634d" }}
              />
              <Text
                className="text-xs font-bold"
                style={{ color: liveConnected ? colors.success[700] : "#7a533e" }}
              >
                {liveConnected ? "Live" : "Connecting…"}
              </Text>
            </View>
            <Pressable
              onPress={handleExport}
              className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-xl active:opacity-90"
              style={{ backgroundColor: "#3b1c0e" }}
            >
              <Ionicons name="download-outline" size={14} color="#f38a3d" />
              <Text className="text-xs font-bold text-white">Export CSV</Text>
            </Pressable>
            <Pressable
              onPress={() => navigation.navigate("Users", { screen: "UsersList", params: { openAdd: true } })}
              className="flex-row items-center gap-1.5 px-3.5 py-2 rounded-xl active:opacity-90"
              style={{ backgroundColor: "#e86f1f" }}
            >
              <Ionicons name="person-add-outline" size={14} color="#fff" />
              <Text className="text-xs font-bold text-white">Add User</Text>
            </Pressable>
          </View>
        </View>
      </View>

      {/* Overview cards */}
      <View className="flex-row flex-wrap gap-3 mb-5">
        <StatCard
          icon="basket-outline"
          label="Today's Sales"
          value={formatMoney(data.dailySales?.totalSales ?? 0)}
          accent="orange"
        />
        <StatCard
          icon="clipboard-outline"
          label="Today's Orders"
          value={overview.todayOrders}
          accent="espresso"
        />
        <StatCard
          icon="wallet-outline"
          label="Total Revenue (MTD)"
          value={formatMoney(sumSales(data.monthlySales))}
          accent="terracotta"
        />
        <StatCard
          icon="restaurant-outline"
          label="Active Tables"
          value={`${available} / ${tables.length}`}
          accent="espresso"
          live
        />
        <StatCard
          icon="fast-food-outline"
          label="Active Menu Items"
          value={activeMenuItems}
          accent="orange"
        />
        <StatCard
          icon="people-outline"
          label="Staff on Duty"
          value={staffOnDuty}
          accent="espresso"
        />
      </View>

      {/* Sales & Revenue Trends */}
      <View className="mb-5">
        <Card className="p-5 rounded-2xl relative overflow-hidden border-[#f0d9c5]">
          <View
            pointerEvents="none"
            style={{ position: "absolute", right: 0, bottom: 0, width: 220, height: 110, opacity: 0.16 }}
          >
            <Svg width="100%" height="100%" viewBox="0 0 220 110">
              <Path d="M0 95 C60 65, 140 110, 220 70 L220 110 L0 110 Z" fill="#e86f1f" />
              <G transform="translate(105, 18)">
                <Path
                  d="M14 34 C34 10, 74 12, 92 34 C74 56, 34 58, 14 34 Z"
                  stroke="#9a5228"
                  strokeWidth={2}
                  fill="none"
                />
                <Path d="M90 34 L108 22 L102 34 L108 46 Z" stroke="#9a5228" strokeWidth={2} fill="none" />
                <Circle cx="30" cy="31" r="2.5" fill="#9a5228" />
                <Path d="M44 23 C49 30, 49 38, 44 45" stroke="#9a5228" strokeWidth={1.6} fill="none" />
              </G>
            </Svg>
          </View>

          <View className="flex-row items-center justify-between mb-5 flex-wrap gap-3" style={{ zIndex: 2 }}>
            <View className="flex-row items-center gap-3">
              <View
                className="w-9 h-9 rounded-xl items-center justify-center"
                style={{ backgroundColor: "#fde9d7" }}
              >
                <Ionicons name="bar-chart" size={18} color="#e86f1f" />
              </View>
              <View>
                <Text className="text-base font-bold" style={{ color: "#2b1409" }}>
                  Sales &amp; Revenue Trends
                </Text>
                <Text className="text-xs mt-0.5" style={{ color: "#8c634d" }}>
                  Comparative performance analysis
                </Text>
              </View>
            </View>
            <View
              className="flex-row rounded-full p-1"
              style={{ backgroundColor: "#f7e6d7" }}
            >
              {["daily", "monthly"].map((period) => {
                const isActive = chartPeriod === period;
                return (
                  <Pressable
                    key={period}
                    onPress={() => setChartPeriod(period)}
                    style={[
                      { paddingHorizontal: 14, paddingVertical: 6, borderRadius: 999 },
                      isActive ? { backgroundColor: "#3b1c0e" } : { backgroundColor: "transparent" },
                    ]}
                  >
                    <Text
                      style={[
                        { fontSize: 12, fontWeight: "700" },
                        isActive ? { color: "#ffffff" } : { color: "#6b432e" },
                      ]}
                    >
                      {period === "daily" ? "Day-wise" : "Month-wise"}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </View>
          <View style={{ zIndex: 2 }}>
            <TrendChart data={chartData} />
          </View>
        </Card>
      </View>

      {/* Today's Recent Orders */}
      <Card className="mb-5 !p-0 rounded-2xl overflow-hidden relative border-[#f0d9c5]">
        <View
          className="p-5 flex-row items-center justify-between"
          style={{ borderBottomWidth: todayRecentOrders.length ? 1 : 0, borderBottomColor: "#f2e2d4" }}
        >
          <View className="flex-row items-center gap-3">
            <View
              className="w-9 h-9 rounded-full items-center justify-center"
              style={{ backgroundColor: "#fde9d7" }}
            >
              <Ionicons name="time-outline" size={18} color="#e86f1f" />
            </View>
            <View>
              <Text className="text-base font-bold" style={{ color: "#2b1409" }}>
                Today's Recent Orders
              </Text>
              <Text className="text-xs mt-0.5" style={{ color: "#8c634d" }}>
                {todayRecentOrders.length === 0
                  ? "No orders placed today."
                  : `Showing all ${todayRecentOrders.length} transaction${todayRecentOrders.length === 1 ? "" : "s"} today`}
              </Text>
            </View>
          </View>
        </View>

        {todayRecentOrders.length === 0 ? (
          <View className="items-center justify-center py-6 px-5 relative">
            <View
              pointerEvents="none"
              style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 56, opacity: 0.2 }}
            >
              <Svg width="100%" height="100%" viewBox="0 0 600 56" preserveAspectRatio="none">
                <Path d="M0 34 C120 12, 240 50, 380 28 C480 12, 540 34, 600 20 L600 56 L0 56 Z" fill="#e86f1f" />
              </Svg>
            </View>
            <Svg width={68} height={44} viewBox="0 0 68 44">
              <Path d="M34 6a3 3 0 1 0 0 6 3 3 0 0 0 0-6z" fill="#c75410" />
              <Path d="M14 34a20 20 0 0 1 40 0H14z" fill="#e86f1f" />
              <Path d="M10 34h48v4H10z" rx={2} fill="#3b1c0e" />
              <Line x1="4" y1="22" x2="9" y2="24" stroke="#e86f1f" strokeWidth={2} strokeLinecap="round" />
              <Line x1="64" y1="22" x2="59" y2="24" stroke="#e86f1f" strokeWidth={2} strokeLinecap="round" />
            </Svg>
            <Text className="text-sm font-bold mt-2" style={{ color: "#2b1409" }}>
              No orders placed today.
            </Text>
            <Text className="text-xs mt-0.5" style={{ color: "#8c634d" }}>
              Enjoy a great day at Indrani Mess!
            </Text>
          </View>
        ) : isMobile ? (
          <View>
            {todayRecentOrders.map((order) => {
              const meta = getOrderStatusMeta(order.status);
              return (
                <View key={order._id} className="px-4 py-3 border-t border-brand-100 gap-1.5">
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="text-sm font-bold text-primary-700">#{order.orderNumber}</Text>
                    <Badge label={meta.label} tone={meta.tone} />
                  </View>
                  <View className="flex-row items-center justify-between gap-2">
                    <Text className="text-sm font-medium text-brand-900 flex-1" numberOfLines={1}>
                      {order.customerName || "—"}
                    </Text>
                    <Text className="text-sm font-bold text-brand-900">
                      {formatMoney(order.finalAmount || order.totalAmount)}
                    </Text>
                  </View>
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs text-brand-500">
                      {order.tableId?.tableNumber === "parcel" ? "Parcel" : `Table ${order.tableId?.tableNumber ?? "—"}`}
                    </Text>
                    <Text className="text-xs text-brand-500">{formatTime(order.orderedAt)}</Text>
                  </View>
                </View>
              );
            })}
          </View>
        ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={true} contentContainerStyle={{ flexGrow: 1 }}>
            <View className="w-full" style={{ flex: 1, minWidth: 680 }}>
              <View className="flex-row px-5 py-3 border-b" style={{ backgroundColor: "#fdf4eb", borderBottomColor: "#f2e2d4" }}>
                <Text className="w-40 text-xs font-bold text-brand-700">ORDER</Text>
                <Text className="flex-1 text-xs font-bold text-brand-700">CUSTOMER</Text>
                <Text className="w-20 text-xs font-bold text-brand-700 text-center">TABLE</Text>
                <Text className="w-24 text-xs font-bold text-brand-700">AMOUNT</Text>
                <Text className="w-32 text-xs font-bold text-brand-700">STATUS</Text>
                <Text className="w-24 text-xs font-bold text-brand-700">TIME</Text>
              </View>
              <ScrollView style={{ maxHeight: 380 }} nestedScrollEnabled={true} showsVerticalScrollIndicator={true}>
                {todayRecentOrders.map((order) => {
                  const meta = getOrderStatusMeta(order.status);
                  return (
                    <View key={order._id} className="flex-row items-center px-5 py-3 border-b border-brand-100">
                      <Text className="w-40 text-sm font-bold text-primary-700 pr-2" numberOfLines={1}>#{order.orderNumber}</Text>
                      <Text className="flex-1 text-sm text-brand-900">{order.customerName ?? "—"}</Text>
                      <Text className="w-20 text-sm text-brand-900 text-center">
                        {order.tableId?.tableNumber === "parcel" ? "Parcel" : (order.tableId?.tableNumber ?? "—")}
                      </Text>
                      <Text className="w-24 text-sm font-bold text-brand-900">
                        {formatMoney(order.finalAmount || order.totalAmount)}
                      </Text>
                      <View className="w-32">
                        <Badge label={meta.label} tone={meta.tone} />
                      </View>
                      <Text className="w-24 text-sm text-brand-500">{formatTime(order.orderedAt)}</Text>
                    </View>
                  );
                })}
              </ScrollView>
            </View>
          </ScrollView>
        )}
      </Card>

      {/* Best sellers / needs attention */}
      <View className="flex-row flex-wrap gap-5">
        <Card className="flex-1 min-w-[250px] p-5 rounded-2xl relative overflow-hidden border-[#f0d9c5]">
          <CardCornerWave color="#e86f1f" />
          <View className="flex-row items-center justify-between mb-4" style={{ zIndex: 2 }}>
            <Text className="text-base font-bold" style={{ color: "#2b1409" }}>
              Best Sellers
            </Text>
            <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
              <Ionicons name="trending-up-outline" size={16} color="#e86f1f" />
            </View>
          </View>
          {bestSellers.length === 0 ? (
            <Text className="text-sm text-brand-500">Not enough order data yet.</Text>
          ) : (
            <View className="gap-3" style={{ zIndex: 2 }}>
              {bestSellers.map((item) => (
                <View key={item.menuItemId} className="flex-row items-center gap-3">
                  <View className="w-11 h-11 rounded-xl items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
                    <Ionicons name="fast-food-outline" size={20} color="#c75410" />
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-semibold text-brand-900">{item.name}</Text>
                    <Text className="text-xs text-brand-500 mt-0.5">{item.totalQuantity} orders all-time</Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>

        <Card className="flex-1 min-w-[250px] p-5 rounded-2xl relative overflow-hidden border-[#f0d9c5]">
          <CardCornerWave color="#c75410" />
          <View className="flex-row items-center justify-between mb-4" style={{ zIndex: 2 }}>
            <Text className="text-base font-bold" style={{ color: "#2b1409" }}>
              Needs Attention
            </Text>
            <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: "#f7e4e4" }}>
              <Ionicons name="warning-outline" size={16} color={colors.danger[600]} />
            </View>
          </View>
          {needsAttention.length === 0 ? (
            <Text className="text-sm text-brand-500">Nothing stands out right now.</Text>
          ) : (
            <View className="gap-3" style={{ zIndex: 2 }}>
              {needsAttention.map((item) => (
                <View key={item.menuItemId} className="flex-row items-center gap-3">
                  <View className="w-11 h-11 rounded-xl bg-danger-50 items-center justify-center">
                    <Ionicons name="fast-food-outline" size={20} color={colors.danger[600]} />
                  </View>
                  <View className="flex-1">
                    <Text className="text-sm font-semibold text-brand-900">{item.name}</Text>
                    <Text className="text-xs text-danger-600 mt-0.5">Low sales — {item.totalQuantity} orders all-time</Text>
                  </View>
                </View>
              ))}
            </View>
          )}
        </Card>
      </View>
    </Screen>
  );
}

const CARD_ACCENT = {
  orange: { circleBg: "#e86f1f", wave: "#e86f1f" },
  espresso: { circleBg: "#4a2411", wave: "#8c5332" },
  terracotta: { circleBg: "#d96317", wave: "#d96317" },
};

function CardCornerWave({ color = "#e86f1f" }) {
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", right: 0, bottom: 0, width: 120, height: 52, opacity: 0.18 }}
    >
      <Svg width="100%" height="100%" viewBox="0 0 120 52" preserveAspectRatio="none">
        <Path d="M0 44 C35 28, 72 48, 120 12 L120 52 L0 52 Z" fill={color} />
      </Svg>
    </View>
  );
}

function StatCard({ icon, label, value, accent = "orange", live = false }) {
  const theme = CARD_ACCENT[accent] ?? CARD_ACCENT.orange;
  return (
    <Card className="flex-1 min-w-[140px] p-4 rounded-2xl relative overflow-hidden border-[#f0d9c5]">
      <CardCornerWave color={theme.wave} />
      <View className="flex-row items-start justify-between mb-3" style={{ zIndex: 2 }}>
        <View
          className="w-10 h-10 rounded-full items-center justify-center"
          style={{ backgroundColor: theme.circleBg }}
        >
          <Ionicons name={icon} size={18} color="#ffffff" />
        </View>
        {live ? (
          <View className="flex-row items-center gap-1 px-2.5 py-1 rounded-full" style={{ backgroundColor: "#fde9d7" }}>
            <View className="w-1.5 h-1.5 rounded-full" style={{ backgroundColor: "#e86f1f" }} />
            <Text className="text-[10px] font-bold" style={{ color: "#c75410" }}>
              Live
            </Text>
          </View>
        ) : null}
      </View>
      <Text className="text-xs font-medium mb-1" style={{ color: "#7a533e", zIndex: 2 }}>
        {label}
      </Text>
      <Text className="text-2xl font-extrabold" style={{ color: "#2b1409", zIndex: 2 }}>
        {value}
      </Text>
    </Card>
  );
}

const CHART_BAR_AREA_HEIGHT = 140;
const CHART_BAR_WIDTH = 34;
const CHART_COLUMN_WIDTH = 54;

function formatDateLabel(dateStr) {
  if (!dateStr) return "";
  const parts = String(dateStr).split("-");
  if (parts.length === 3) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
    return d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
  }
  if (parts.length === 2) {
    const d = new Date(Number(parts[0]), Number(parts[1]) - 1, 1);
    return d.toLocaleDateString(undefined, { month: "short", year: "2-digit" });
  }
  const d = new Date(dateStr);
  return Number.isNaN(d.getTime()) ? dateStr : d.toLocaleDateString(undefined, { day: "numeric", month: "short" });
}

function getBarColor(index, total) {
  if (index === total - 1) return "#b84708";
  if (index >= total - 2) return "#e87a24";
  return "#f5b076";
}

function TrendChart({ data }) {
  const max = useMemo(() => (data ?? []).reduce((acc, d) => Math.max(acc, d?.totalSales || 0), 1), [data]);

  if (!data?.length) {
    return <Text className="text-sm text-brand-500">Not enough data yet.</Text>;
  }

  return (
    <View className="flex-row items-end gap-2">
      <View
        className="justify-between items-end pr-1"
        style={{ height: CHART_BAR_AREA_HEIGHT, marginBottom: 20 }}
      >
        <Text className="text-[10px] font-medium" style={{ color: "#8c634d" }}>
          {formatCompactMoney(max)}
        </Text>
        <Text className="text-[10px] font-medium" style={{ color: "#8c634d" }}>
          {formatCompactMoney(max / 2)}
        </Text>
        <Text className="text-[10px] font-medium" style={{ color: "#8c634d" }}>
          ₹0
        </Text>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} className="flex-1" contentContainerStyle={{ flexGrow: 1 }}>
        <View className="flex-row items-end gap-3 w-full px-1">
          {data.map((day, i) => {
            const barHeight = Math.max(8, Math.round(((day?.totalSales || 0) / max) * CHART_BAR_AREA_HEIGHT)) || 8;
            return (
              <View key={day.date || i} className="items-center gap-1" style={{ width: CHART_COLUMN_WIDTH }}>
                <Text className="text-[10px] font-bold" style={{ color: "#2b1409" }}>
                  {formatCompactMoney(day.totalSales)}
                </Text>
                <View style={{ height: CHART_BAR_AREA_HEIGHT, width: CHART_BAR_WIDTH, justifyContent: "flex-end" }}>
                  <View
                    style={{
                      height: barHeight,
                      width: CHART_BAR_WIDTH,
                      borderTopLeftRadius: 6,
                      borderTopRightRadius: 6,
                      backgroundColor: getBarColor(i, data.length),
                    }}
                  />
                </View>
                <Text className="text-[10px] font-medium" style={{ color: "#7a533e" }}>
                  {formatDateLabel(day.date)}
                </Text>
              </View>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}
