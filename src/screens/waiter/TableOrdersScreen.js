import { useCallback, useState } from "react";
import { View, Text, Pressable, LayoutAnimation, UIManager, Platform, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { Screen, Card, Badge, LoadingIndicator, ErrorBanner, EmptyState } from "../../components/ui";
import { useAsync } from "../../lib/useAsync";
import { ordersApi } from "../../api/orders.api";
import { getOrderStatusMeta } from "../../theme/status";
import { colors } from "../../theme/colors";
import { InlineOrderManager, InlineNewOrderForm } from "./InlineOrderPanels";

if (
  Platform.OS === "android" &&
  !global?.nativeFabricUIManager &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

function formatMoney(value) {
  return `₹${(value ?? 0).toFixed(2)}`;
}

function formatTime(value) {
  return new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

// Hub screen for an occupied table — a table can now carry several
// concurrent orders (multiple customers sharing/splitting the table, see
// .claude/skills/restaurant-workflow), so tapping an occupied table on
// WaiterTablesScreen lands here instead of jumping straight into a single
// order. Each row opens that customer's OrderDetail; "Add New Customer"
// starts a fresh order on the same table without disturbing the others.
export function TableOrdersScreen({ route, navigation }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const { tableId, tableNumber, capacity } = route.params;
  const [expandedOrderId, setExpandedOrderId] = useState(null);
  const [addingCustomer, setAddingCustomer] = useState(false);

  const toggleExpand = (id) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedOrderId((prev) => (prev === id ? null : id));
    setAddingCustomer(false);
  };

  const toggleAddingCustomer = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setAddingCustomer((prev) => !prev);
    setExpandedOrderId(null);
  };

  const {
    data: orders,
    loading,
    error,
    refetch,
  } = useAsync(async () => {
    const { data } = await ordersApi.list({ tableId, excludeClosed: true, sort: "asc" });
    return data;
  }, [tableId]);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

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
          style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: isMobile ? 120 : 220, opacity: 0.9 }}
        >
          <Svg width="100%" height="100%" viewBox="0 0 220 96" preserveAspectRatio="none">
            <Path d="M30 0 C80 38, 145 74, 220 24 L220 96 L0 96 C70 86, 115 52, 30 0 Z" fill="#fae5d2" />
            <Path d="M90 0 C140 42, 180 58, 220 16 L220 96 L80 96 C145 78, 165 42, 90 0 Z" fill="#e86f1f" opacity={0.2} />
          </Svg>
        </View>
        <View className="flex-row items-center gap-3" style={{ zIndex: 2 }}>
          <Pressable
            onPress={() => navigation.goBack()}
            hitSlop={8}
            className="w-9 h-9 rounded-full items-center justify-center"
            style={{ backgroundColor: "#fde9d7" }}
          >
            <Ionicons name="arrow-back" size={18} color="#8a2e00" />
          </Pressable>
          <View className="flex-1">
            <View className="flex-row items-center gap-2 flex-wrap">
              <Text className={`${isMobile ? "text-xl" : "text-2xl"} font-extrabold`} style={{ color: "#2b1409" }}>
                Table {tableNumber}
              </Text>
              <Badge label="Occupied" tone="danger" />
            </View>
            {capacity ? (
              <Text className="text-xs mt-1" style={{ color: "#7a533e" }}>
                {capacity} Seats
              </Text>
            ) : null}
          </View>
        </View>
      </View>

      {loading ? <LoadingIndicator /> : null}
      <ErrorBanner message={error} />

      {!loading && orders?.length === 0 ? (
        <Card className="rounded-2xl border-[#f0d9c5]">
          <EmptyState title="No active orders" subtitle="Add a customer to start an order at this table." />
        </Card>
      ) : null}

      <View className="gap-3 max-w-[640px]">
        {(orders ?? []).map((order) => {
          const statusMeta = getOrderStatusMeta(order.status);
          const isExpanded = expandedOrderId === order._id;
          return (
            <View key={order._id} className="relative">
              <Pressable onPress={() => toggleExpand(order._id)}>
                <Card className={`gap-2 rounded-2xl border-[#f0d9c5] ${isExpanded ? "border-b-0 rounded-b-none" : ""}`}>
                  <View className="flex-row items-center justify-between">
                    <Text className="text-sm font-bold" style={{ color: "#c75410" }}>#{order.orderNumber}</Text>
                    <Badge label={statusMeta.label} tone={statusMeta.tone} />
                  </View>
                  <View className="flex-row items-center justify-between">
                    <View className="flex-row items-center gap-2">
                      <Ionicons name="person-outline" size={14} color="#8c634d" />
                      <Text className="text-sm font-semibold" style={{ color: "#2b1409" }}>
                        {order.customerName ?? "—"}
                        {order.seatNumber ? ` (Seat ${order.seatNumber})` : ""}
                      </Text>
                    </View>
                    <Text className="text-xs" style={{ color: "#8c634d" }}>{formatTime(order.orderedAt)}</Text>
                  </View>
                  <View className="flex-row items-center justify-between mt-1">
                    <Text className="text-sm font-bold" style={{ color: "#2b1409" }}>{formatMoney(order.totalAmount)}</Text>
                    <Ionicons name={isExpanded ? "chevron-up" : "chevron-down"} size={16} color="#8c634d" />
                  </View>
                </Card>
              </Pressable>
              {isExpanded ? (
                <View className="px-4 py-3 bg-white border border-t-0 rounded-b-2xl overflow-hidden" style={{ borderColor: "#f0d9c5" }}>
                  <InlineOrderManager orderId={order._id} onChanged={refetch} />
                </View>
              ) : null}
            </View>
          );
        })}

        {addingCustomer ? (
          <View className="bg-white border rounded-2xl px-4 py-3" style={{ borderColor: "#f0d9c5" }}>
            <InlineNewOrderForm
              tableId={tableId}
              isParcel={tableNumber === "parcel"}
              onCancel={toggleAddingCustomer}
              onCreated={(newOrderId) => {
                refetch();
                toggleExpand(newOrderId);
              }}
            />
          </View>
        ) : (
          <Pressable
            onPress={toggleAddingCustomer}
            className="border border-dashed rounded-2xl py-3.5 flex-row items-center justify-center gap-2 active:opacity-80"
            style={{ borderColor: "#d98b55", backgroundColor: "#fff9f3" }}
          >
            <Ionicons name="person-add-outline" size={16} color="#c75410" />
            <Text className="text-sm font-bold" style={{ color: "#c75410" }}>Add New Customer</Text>
          </Pressable>
        )}
      </View>
    </Screen>
  );
}
