import { useCallback, useEffect, useMemo } from "react";
import { View, Text, Pressable, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import { io } from "socket.io-client";
import Svg, { Path } from "react-native-svg";
import { Screen, Card, Badge, LoadingIndicator, ErrorBanner, toast } from "../../components/ui";
import { useAuthStore } from "../../stores/authStore";
import { useAsync } from "../../lib/useAsync";
import { SOCKET_URL } from "../../lib/env";
import { tablesApi } from "../../api/tables.api";
import { ordersApi } from "../../api/orders.api";
import { menuItemsApi } from "../../api/menuItems.api";
import { colors } from "../../theme/colors";
import { WIDE_BREAKPOINT } from "../../navigation/AdminShell";
import { useReadyToDeliverItems } from "./useReadyToDeliverItems";

function isToday(value) {
  if (!value) return false;
  return new Date(value).toDateString() === new Date().toDateString();
}

function formatOrderTime(value) {
  if (!value) return "—";
  return new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

// How long a row has been waiting drives its color-coded urgency indicator —
// green while fresh, amber once it's been sitting a while, red once it's
// been waiting long enough that it needs attention now.
// Full static class strings (not interpolated) so NativeWind's content
// scanner picks every one up regardless of which tone is used at runtime —
// see components/ui/Badge.js for the same rule.
const WAIT_DOT_CLASS = {
  success: "bg-success-500",
  warning: "bg-warning-500",
  danger: "bg-danger-500",
};

function getWaitMeta(orderedAt) {
  const waitMin = Math.max(0, Math.round((Date.now() - new Date(orderedAt).getTime()) / 60000));
  if (waitMin >= 15) return { tone: "danger", label: `${waitMin}m` };
  if (waitMin >= 5) return { tone: "warning", label: `${waitMin}m` };
  return { tone: "success", label: waitMin <= 0 ? "new" : `${waitMin}m` };
}

// Floor Overview — a floor-wide snapshot (all active orders/tables, not just
// this waiter's own), matching the "Floor Overview" framing of the design.
export function WaiterDashboardScreen() {
  const user = useAuthStore((s) => s.user);
  const token = useAuthStore((s) => s.token);
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_BREAKPOINT;
  const isMobile = width < 640;

  const { data, loading, error, refetch } = useAsync(async () => {
    const [tables, orders, menuItems] = await Promise.all([
      tablesApi.list(),
      ordersApi.list({ limit: 10 }),
      menuItemsApi.list(),
    ]);
    return { tables: tables.data, orders: orders.data, menuItems: menuItems.data };
  }, []);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  // Keeps live counts accurate when tables/orders change from other devices.
  useEffect(() => {
    if (!token) return undefined;
    const socket = io(SOCKET_URL, { auth: { channel: "dashboard", token } });
    const refresh = () => refetch();
    socket.on("table:status-changed", refresh);
    socket.on("order:created", refresh);
    socket.on("order:updated", refresh);
    socket.on("order:status-changed", refresh);
    socket.on("order:closed", refresh);
    return () => socket.disconnect();
  }, [token, refetch]);

  const tables = data?.tables ?? [];
  const orders = data?.orders ?? [];
  const menuItems = data?.menuItems ?? [];

  const {
    rows: deliveryRows,
    loading: deliveryLoading,
    connected: deliveryConnected,
    deliverItem,
  } = useReadyToDeliverItems();

  const stats = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== "closed").length;
    const preparing = orders.filter((o) => o.status === "preparing").length;
    const deliveredToday = orders.filter((o) => o.status !== "created" && isToday(o.deliveredAt)).length;
    const available = tables.filter((t) => t.status === "available").length;
    const occupied = tables.filter((t) => t.status === "occupied").length;
    const unavailableItems = menuItems.filter((m) => !m.isAvailable).length;
    return { activeOrders, preparing, deliveredToday, available, occupied, unavailableItems };
  }, [orders, tables, menuItems]);

  async function handleDeliver(row) {
    try {
      await deliverItem(row);
      toast.success("Item Delivered", row.itemName ? `${row.itemName} marked delivered.` : "Marked delivered.");
    } catch (err) {
      toast.error("Couldn't Deliver Item", err.message);
    }
  }

  if (loading) {
    return (
      <Screen className="bg-[#fdf4eb]">
        <LoadingIndicator />
      </Screen>
    );
  }
  if (error) {
    return (
      <Screen className="bg-[#fdf4eb]">
        <ErrorBanner message={error} />
      </Screen>
    );
  }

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
        <View className="flex-row items-center justify-between gap-3" style={{ zIndex: 2 }}>
          <View className="flex-1 min-w-[160px]">
            <Text className={`${isMobile ? "text-xl" : "text-2xl"} font-extrabold`} style={{ color: "#2b1409" }}>
              Waiter Overview
            </Text>
            <Text className="text-sm mt-1" style={{ color: "#7a533e" }}>
              Hello, {user?.name?.split(" ")[0] ?? "there"}. You have {stats.activeOrders} active order
              {stats.activeOrders === 1 ? "" : "s"}.
            </Text>
          </View>
          <View
            className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full"
            style={{
              backgroundColor: deliveryConnected ? "#d1fae5" : "#f7e6d7",
            }}
          >
            <View
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: deliveryConnected ? colors.success[600] : "#8c634d" }}
            />
            <Text
              className="text-xs font-bold"
              style={{ color: deliveryConnected ? colors.success[700] : "#7a533e" }}
            >
              {deliveryConnected ? "Live" : "Connecting…"}
            </Text>
          </View>
        </View>
      </View>

      {/* Stat cards — desktop/tablet only. On phones the waiter only needs
          the Ready to Deliver queue front and center. */}
      {isWide ? (
        <View className="flex-row flex-wrap gap-3 mb-5">
          <StatCard icon="flash-outline" label="Active Orders" value={stats.activeOrders} tone="primary" />
          <StatCard
            icon="flame-outline"
            label="Preparing"
            value={stats.preparing}
            tone="secondary"
            sublabel="in Kitchen"
          />
          <StatCard icon="checkmark-circle-outline" label="Delivered" value={stats.deliveredToday} tone="success" />
          <StatCard icon="checkmark-done-outline" label="Available Tables" value={stats.available} tone="success" />
          <StatCard icon="people-outline" label="Occupied Tables" value={stats.occupied} tone="danger" />
        </View>
      ) : null}

      <View className={isWide ? "flex-row flex-wrap gap-5" : "gap-5"}>
        {/* Ready to Deliver Items */}
        <View style={isWide ? { flexGrow: 2, flexShrink: 1, flexBasis: 480 } : undefined}>
          <Card className="!p-0 rounded-2xl overflow-hidden relative border-[#f0d9c5]">
            <View
              className="flex-row items-center justify-between px-5 py-3.5 border-b flex-wrap gap-2"
              style={{ backgroundColor: "#fff9f3", borderBottomColor: "#f2e2d4" }}
            >
              <View className="flex-row items-center gap-2.5">
                <View
                  className="w-8 h-8 rounded-full items-center justify-center"
                  style={{ backgroundColor: "#fde9d7" }}
                >
                  <Ionicons name="fast-food-outline" size={16} color="#e86f1f" />
                </View>
                <Text className="text-sm font-bold" style={{ color: "#2b1409" }}>
                  Ready to Deliver Items
                </Text>
              </View>
              <View className="px-2.5 py-1 rounded-full" style={{ backgroundColor: "#f7e6d7" }}>
                <Text className="text-xs font-semibold" style={{ color: "#7a533e" }}>
                  {deliveryRows.length} item{deliveryRows.length === 1 ? "" : "s"} waiting
                </Text>
              </View>
            </View>

            {deliveryLoading && deliveryRows.length === 0 ? (
              <LoadingIndicator />
            ) : deliveryRows.length === 0 ? (
              <View className="items-center justify-center py-8 px-5 relative">
                <View
                  pointerEvents="none"
                  style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 50, opacity: 0.16 }}
                >
                  <Svg width="100%" height="100%" viewBox="0 0 600 50" preserveAspectRatio="none">
                    <Path d="M0 30 C130 10, 250 45, 390 24 C490 10, 545 32, 600 18 L600 50 L0 50 Z" fill="#e86f1f" />
                  </Svg>
                </View>
                <View
                  className="w-12 h-12 rounded-full items-center justify-center mb-2.5"
                  style={{ backgroundColor: "#fde9d7" }}
                >
                  <Ionicons name="checkmark-done-outline" size={22} color="#e86f1f" />
                </View>
                <Text className="text-sm font-bold" style={{ color: "#2b1409" }}>
                  All caught up
                </Text>
                <Text className="text-xs mt-0.5 text-center" style={{ color: "#8c634d" }}>
                  No items waiting to be delivered.
                </Text>
              </View>
            ) : (
              deliveryRows.map((row, index) => {
                const waitMeta = getWaitMeta(row.orderedAt);
                return (
                  <View
                    key={row.key}
                    className={`px-5 py-3.5 ${index > 0 ? "border-t" : ""}`}
                    style={index > 0 ? { borderTopColor: "#f2e2d4" } : undefined}
                  >
                    <View className="flex-row items-center justify-between flex-wrap gap-2">
                      <View className="flex-row items-center gap-1.5 flex-1 pr-2 flex-wrap">
                        <View className={`w-1.5 h-1.5 rounded-full ${WAIT_DOT_CLASS[waitMeta.tone]}`} />
                        <Text className="text-sm font-bold" style={{ color: "#c75410" }}>
                          {row.tableNumber === "parcel" ? "Parcel" : (row.tableNumber ?? "—")}
                        </Text>
                        <Text className="text-sm font-medium flex-shrink" style={{ color: "#2b1409" }} numberOfLines={1}>
                          {row.customerName ?? "—"}
                          {row.seatNumber ? ` (Seat ${row.seatNumber})` : ""}
                        </Text>
                      </View>
                      <Pressable
                        onPress={() => handleDeliver(row)}
                        className="flex-row items-center gap-1.5 px-3.5 py-1.5 rounded-xl active:opacity-90"
                        style={{ backgroundColor: "#e86f1f" }}
                      >
                        <Ionicons name="checkmark-done-outline" size={14} color="#fff" />
                        <Text className="text-xs font-bold text-white">Deliver</Text>
                      </Pressable>
                    </View>
                    <View className="flex-row items-center justify-between flex-wrap gap-2 mt-1.5">
                      <Text className="flex-1 pr-2 text-sm" style={{ color: "#5c4e49" }} numberOfLines={1}>
                        {row.itemName ?? "Item"} <Text style={{ color: "#8c634d" }}>×{row.quantity}</Text>
                      </Text>
                      <View className="flex-row items-center gap-1.5">
                        <Text className="text-xs" style={{ color: "#8c634d" }}>{formatOrderTime(row.orderedAt)}</Text>
                        <Badge label={waitMeta.label} tone={waitMeta.tone} />
                      </View>
                    </View>
                  </View>
                );
              })
            )}
          </Card>
        </View>

        {/* Unavailable Items warning — desktop/tablet only. */}
        {isWide && stats.unavailableItems > 0 ? (
          <View style={{ flexGrow: 1, flexShrink: 1, flexBasis: 260 }} className="gap-3">
            <Card className="rounded-2xl p-4 border-[#f7d8b5] !bg-[#fffbeb]">
              <View className="flex-row items-center gap-2.5 mb-1.5">
                <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: "#fef3c7" }}>
                  <Ionicons name="warning-outline" size={16} color={colors.warning[600]} />
                </View>
                <Text className="text-sm font-bold text-warning-700">Unavailable Items</Text>
              </View>
              <Text className="text-xs text-warning-700">
                {stats.unavailableItems} menu item{stats.unavailableItems === 1 ? " is" : "s are"} currently marked
                unavailable.
              </Text>
            </Card>
          </View>
        ) : null}
      </View>
    </Screen>
  );
}

const STAT_TONE = {
  brand: { circleBg: "#4a2411", wave: "#8c5332" },
  primary: { circleBg: "#e86f1f", wave: "#e86f1f" },
  secondary: { circleBg: "#3b1c0e", wave: "#6e3b22" },
  success: { circleBg: "#059669", wave: "#10b981" },
  danger: { circleBg: "#c43a3a", wave: "#e86f1f" },
};

function StatCard({ icon, label, value, tone = "brand", sublabel }) {
  const t = STAT_TONE[tone] ?? STAT_TONE.brand;
  return (
    <Card className="flex-1 min-w-[150px] p-4 rounded-2xl relative overflow-hidden border-[#f0d9c5]">
      <View
        pointerEvents="none"
        style={{ position: "absolute", right: 0, bottom: 0, width: 110, height: 46, opacity: 0.16 }}
      >
        <Svg width="100%" height="100%" viewBox="0 0 110 46" preserveAspectRatio="none">
          <Path d="M0 40 C35 22, 70 42, 110 10 L110 46 L0 46 Z" fill={t.wave} />
        </Svg>
      </View>
      <View
        className="w-10 h-10 rounded-full items-center justify-center mb-3"
        style={{ backgroundColor: t.circleBg, zIndex: 2 }}
      >
        <Ionicons name={icon} size={18} color="#ffffff" />
      </View>
      <Text className="text-xs font-medium mb-1" style={{ color: "#7a533e", zIndex: 2 }}>
        {label}
        {sublabel ? ` ${sublabel}` : ""}
      </Text>
      <Text className="text-2xl font-extrabold" style={{ color: "#2b1409", zIndex: 2 }}>
        {value}
      </Text>
    </Card>
  );
}
