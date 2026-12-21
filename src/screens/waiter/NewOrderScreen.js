import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ionicons } from "@expo/vector-icons";
import { io } from "socket.io-client";
import Svg, { Path } from "react-native-svg";
import { Screen, Card, Badge, Button, TextField, LoadingIndicator, ErrorBanner, EmptyState, Divider, CancelPromptModal, confirm, toast } from "../../components/ui";
import { useAsync } from "../../lib/useAsync";
import { useAuthStore } from "../../stores/authStore";
import { SOCKET_URL } from "../../lib/env";
import { tablesApi } from "../../api/tables.api";
import { ordersApi } from "../../api/orders.api";
import { categoriesApi } from "../../api/categories.api";
import { menuItemsApi } from "../../api/menuItems.api";
import { getOrderStatusMeta, getItemStatusMeta, getTableStatusMeta } from "../../theme/status";
import { colors } from "../../theme/colors";
import { MenuItemPicker, MenuSearchFilter, filterMenu } from "./MenuItemPicker";

function formatMoney(value) {
  return `₹${(value ?? 0).toFixed(2)}`;
}

function formatTime(value) {
  return new Date(value).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit" });
}

// Single-page order flow — combines table selection (NewOrder), new-order
// builder (Customer -> Menu -> Summary), existing-order detail/management,
// and adding more items in one screen without navigating across multiple pages.
export function NewOrderScreen({ route, navigation }) {
  const params = route?.params ?? {};
  const [selectedTable, setSelectedTable] = useState(() =>
    params.tableId
      ? { tableId: params.tableId, tableNumber: params.tableNumber, capacity: params.capacity }
      : null
  );
  const [activeOrderId, setActiveOrderId] = useState(() => params.orderId ?? null);

  useEffect(() => {
    setActiveOrderId(params.orderId ?? null);
    setSelectedTable(
      params.tableId
        ? { tableId: params.tableId, tableNumber: params.tableNumber, capacity: params.capacity }
        : null
    );
  }, [params.orderId, params.tableId, params.tableNumber, params.capacity]);

  if (activeOrderId) {
    return (
      <ExistingOrderView
        orderId={activeOrderId}
        tableNumber={selectedTable?.tableNumber ?? params.tableNumber}
        navigation={navigation}
      />
    );
  }

  if (selectedTable) {
    return (
      <NewOrderView
        tableId={selectedTable.tableId}
        tableNumber={selectedTable.tableNumber}
        capacity={selectedTable.capacity}
        onBack={params.tableId ? () => navigation.goBack() : () => setSelectedTable(null)}
        onCreated={(createdOrderId) => setActiveOrderId(createdOrderId)}
      />
    );
  }

  return (
    <TablePickerView
      navigation={navigation}
      onSelectTable={(table) =>
        setSelectedTable({
          tableId: table._id,
          tableNumber: table.tableNumber,
          capacity: table.capacity,
        })
      }
    />
  );
}

// Table picker for starting a brand new order — deliberately shows only
// "available" tables (an occupied/reserved/maintenance table can't seat a
// new walk-in), unlike WaiterTablesScreen's full floor map.
function TablePickerView({ navigation, onSelectTable }) {
  const {
    data: tables,
    loading,
    error,
    refetch,
  } = useAsync(async () => {
    const { data } = await tablesApi.list();
    return data;
  }, []);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  // Exclude the dedicated parcel table — it is started via the "Take Parcel"
  // button in WaiterTablesScreen, not from this dining-table picker.
  const availableTables = (tables ?? []).filter(
    (t) => t.status === "available" && t.tableNumber !== "parcel"
  );

  const { width } = useWindowDimensions();
  const isMobile = width < 640;

  return (
    <Screen className="bg-[#fdf4eb]">
      <WaiterHeroBanner
        onBack={() => navigation.goBack()}
        title="New Order"
        subtitle="Pick an available table to seat."
        isMobile={isMobile}
      />

      {loading ? <LoadingIndicator /> : null}
      <ErrorBanner message={error} />

      {!loading && availableTables.length === 0 ? (
        <Card className="rounded-2xl border-[#f0d9c5]">
          <EmptyState title="No available tables" subtitle="Every table is currently occupied, reserved, or under maintenance." />
        </Card>
      ) : (
        <View className="flex-row flex-wrap gap-3">
          {availableTables.map((table) => (
            <Pressable
              key={table._id}
              onPress={() => onSelectTable(table)}
              className="flex-1 min-w-[140px] max-w-[220px]"
            >
              <Card className="rounded-2xl relative overflow-hidden border-[#f0d9c5]">
                <View
                  pointerEvents="none"
                  style={{ position: "absolute", right: 0, bottom: 0, width: 100, height: 42, opacity: 0.14 }}
                >
                  <Svg width="100%" height="100%" viewBox="0 0 100 42" preserveAspectRatio="none">
                    <Path d="M0 36 C30 20, 62 38, 100 10 L100 42 L0 42 Z" fill="#e86f1f" />
                  </Svg>
                </View>
                <View className="flex-row items-start justify-between" style={{ zIndex: 2 }}>
                  <Badge label="Available" tone="success" />
                  <View className="items-end">
                    <View className="flex-row items-center gap-1">
                      <Ionicons name="people-outline" size={12} color="#8c634d" />
                      <Text className="text-xs font-bold" style={{ color: "#2b1409" }}>{table.capacity}</Text>
                    </View>
                    <Text className="text-[10px]" style={{ color: "#8c634d" }}>Seats</Text>
                  </View>
                </View>
                <View className="items-center justify-center py-5" style={{ zIndex: 2 }}>
                  <View
                    className="w-16 h-16 rounded-full border-2 items-center justify-center"
                    style={{ backgroundColor: "#fde9d7", borderColor: "#e86f1f" }}
                  >
                    <Text className="text-sm font-extrabold" style={{ color: "#8a2e00" }}>
                      {table.tableNumber}
                    </Text>
                  </View>
                </View>
              </Card>
            </Pressable>
          ))}
        </View>
      )}
    </Screen>
  );
}

const customerSchema = z.object({
  name: z.string().trim().min(1, "Customer name is required"),
  membersCount: z
    .string()
    .trim()
    .min(1, "Members count is required")
    .refine((val) => /^\d+$/.test(val) && Number(val) >= 1, "Enter a valid members count (at least 1)"),
  seatNumber: z.string().optional(),
});

const STEP_LABELS = ["Customer", "Menu", "Summary"];

// Three-step new-order builder: Customer Details (name + optional seat) ->
// Menu Selection (search + category filter) -> Order Summary (review,
// Submit/Cancel) — see .claude/skills/restaurant-workflow/skill.md.
function NewOrderView({ tableId, tableNumber, capacity, onBack, onCreated }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const [step, setStep] = useState(0);
  const [quantities, setQuantities] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [menuQuery, setMenuQuery] = useState("");
  const [categoryId, setCategoryId] = useState(null);

  const { data, loading, error } = useAsync(async () => {
    const [{ data: categories }, { data: items }] = await Promise.all([
      categoriesApi.list(true),
      menuItemsApi.list({ availableOnly: true }),
    ]);
    return { categories, items };
  }, []);

  const {
    control,
    handleSubmit,
    trigger,
    getValues,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(customerSchema), defaultValues: { name: "", membersCount: "", seatNumber: "" } });

  function updateQuantity(menuItemId, delta) {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[menuItemId] ?? 0) + delta);
      return { ...prev, [menuItemId]: next };
    });
  }

  const selectedItems = useMemo(() => {
    if (!data?.items) return [];
    return data.items
      .filter((item) => (quantities[item._id] ?? 0) > 0)
      .map((item) => ({ item, quantity: quantities[item._id] }));
  }, [data?.items, quantities]);

  const isParcel = tableNumber === "parcel";
  const totalQuantity = selectedItems.reduce((sum, { quantity }) => sum + quantity, 0);
  const itemsTotal = selectedItems.reduce((sum, { item, quantity }) => sum + item.price * quantity, 0);
  const parcelTotal = isParcel
    ? selectedItems.reduce((sum, { item, quantity }) => sum + (item.parcelCharge ?? 0) * quantity, 0)
    : 0;
  const orderTotal = itemsTotal + parcelTotal;

  const { filteredCategories, filteredItems } = useMemo(
    () => filterMenu(data?.categories, data?.items, menuQuery, categoryId),
    [data?.categories, data?.items, menuQuery, categoryId]
  );

  async function goToMenu() {
    const valid = await trigger(["name", "membersCount"]);
    if (valid) setStep(1);
  }

  function goToSummary() {
    if (selectedItems.length === 0) {
      setSubmitError("Select at least one item");
      return;
    }
    setSubmitError(null);
    setStep(2);
  }

  async function onSubmit(customer) {
    setSubmitError(null);
    try {
      const { data: created } = await ordersApi.create({
        tableId,
        seatNumber: customer.seatNumber,
        customerName: customer.name,
        membersCount: Number(customer.membersCount),
        items: selectedItems.map(({ item, quantity }) => ({ menuItemId: item._id, quantity })),
      });
      onCreated(created.order._id);
    } catch (err) {
      setSubmitError(err.message);
    }
  }

  return (
    <Screen className="bg-[#fdf4eb]">
      <WaiterHeroBanner
        onBack={onBack}
        title={tableNumber === "parcel" ? "Parcel Order" : `Table ${tableNumber}`}
        badge={<Badge label="New Order" tone="info" />}
        subtitle={capacity ? `${capacity} Seats` : null}
        right={<StepIndicator step={step} />}
        isMobile={isMobile}
      />

      {loading ? <LoadingIndicator /> : null}
      <ErrorBanner message={error} />

      {step === 0 ? (
        <Card className="gap-3 max-w-[480px] rounded-2xl border-[#f0d9c5]">
          <Text className="text-base font-bold" style={{ color: "#2b1409" }}>Customer Details</Text>
          <Controller
            control={control}
            name="name"
            render={({ field: { value, onChange, onBlur } }) => (
              <TextField label="Name" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.name?.message} />
            )}
          />
          <Controller
            control={control}
            name="membersCount"
            render={({ field: { value, onChange, onBlur } }) => (
              <TextField
                label="Members Count"
                value={value}
                onChangeText={onChange}
                onBlur={onBlur}
                placeholder="e.g. 2"
                keyboardType="number-pad"
                error={errors.membersCount?.message}
              />
            )}
          />
          <Controller
            control={control}
            name="seatNumber"
            render={({ field: { value, onChange, onBlur } }) => (
              <TextField label="Seat Number (Optional)" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.seatNumber?.message} />
            )}
          />
          <Button label="Next: Select Items" onPress={goToMenu} className="mt-2" />
        </Card>
      ) : null}

      {step === 1 ? (
        <View className="gap-4">
          <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5]">
            <View className="p-5 border-b" style={{ backgroundColor: "#fff9f3", borderBottomColor: "#f2e2d4" }}>
              <Text className="text-base font-bold mb-3" style={{ color: "#2b1409" }}>Select Items</Text>
              <MenuSearchFilter
                query={menuQuery}
                onQueryChange={setMenuQuery}
                categories={data?.categories}
                categoryId={categoryId}
                onCategoryChange={setCategoryId}
              />
            </View>
            <View className="p-5">
              <MenuItemPicker
                categories={filteredCategories}
                items={filteredItems}
                quantities={quantities}
                onChange={updateQuantity}
                isParcel={isParcel}
              />
            </View>
          </Card>

          <ErrorBanner message={submitError} />
          <Card className="flex-row items-center justify-between flex-wrap gap-3 rounded-2xl border-[#f0d9c5]">
            <Text className="text-sm text-brand-500">
              {selectedItems.length} item{selectedItems.length === 1 ? "" : "s"} · {totalQuantity} qty ·{" "}
              {formatMoney(orderTotal)}
              {parcelTotal > 0 ? ` (incl. ${formatMoney(parcelTotal)} parcel)` : ""}
            </Text>
            <View className="flex-row gap-2">
              <Button label="Back" variant="outline" onPress={() => setStep(0)} />
              <Button label="Review Order" onPress={goToSummary} />
            </View>
          </Card>
        </View>
      ) : null}

      {step === 2 ? (
        <View className={isMobile ? "gap-5" : "flex-row flex-wrap gap-5"}>
          <View style={isMobile ? undefined : { flexGrow: 2, flexShrink: 1, flexBasis: 400 }} className="gap-5">
            <Card className="gap-3 rounded-2xl border-[#f0d9c5]">
              <View className="flex-row items-center justify-between">
                <Text className="text-base font-bold" style={{ color: "#2b1409" }}>Order Summary</Text>
                <Pressable onPress={() => setStep(1)}>
                  <Text className="text-xs font-bold" style={{ color: "#c75410" }}>Back to Menu</Text>
                </Pressable>
              </View>
              <View className="flex-row flex-wrap gap-5">
                <SummaryField label="Customer" value={getValues("name")} />
                <SummaryField label="Members" value={getValues("membersCount")} />
                <SummaryField label="Seat" value={getValues("seatNumber")} />
                <SummaryField label="Table" value={tableNumber === "parcel" ? "Parcel" : `Table ${tableNumber}`} />
              </View>
            </Card>
            <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5]">
              <View className="px-5 py-3.5 border-b" style={{ backgroundColor: "#fff9f3", borderBottomColor: "#f2e2d4" }}>
                <Text className="text-base font-bold" style={{ color: "#2b1409" }}>Ordered Items</Text>
              </View>
              <View className="px-5">
                {selectedItems.map(({ item, quantity }, index) => (
                  <View
                    key={item._id}
                    className={`flex-row items-center justify-between py-3 ${index > 0 ? "border-t border-brand-100" : ""}`}
                  >
                    <Text className="text-sm font-medium text-brand-900 flex-1 pr-2">{item.name}</Text>
                    <Text className="text-xs text-brand-500 mr-3">×{quantity}</Text>
                    <Text className="text-sm font-bold text-primary-700">{formatMoney(item.price * quantity)}</Text>
                  </View>
                ))}
              </View>
            </Card>
          </View>

          <View style={isMobile ? undefined : { flexGrow: 1, flexShrink: 1, flexBasis: 260 }}>
            <Card className="gap-3 rounded-2xl border-[#f0d9c5]">
              <Text className="text-sm font-bold" style={{ color: "#2b1409" }}>Bill Summary</Text>
              <View className="flex-row items-center justify-between">
                <Text className="text-sm text-brand-500">Total Quantity</Text>
                <Text className="text-sm font-semibold text-brand-900">{totalQuantity}</Text>
              </View>
              <View className="flex-row items-center justify-between">
                <Text className="text-sm text-brand-500">Items</Text>
                <Text className="text-sm font-semibold text-brand-900">{selectedItems.length}</Text>
              </View>
              {parcelTotal > 0 ? (
                <View className="flex-row items-center justify-between">
                  <Text className="text-sm text-brand-500">Parcel Charge</Text>
                  <Text className="text-sm font-semibold" style={{ color: "#c75410" }}>
                    +{formatMoney(parcelTotal)}
                  </Text>
                </View>
              ) : null}
              <Divider />
              <View className="flex-row items-center justify-between">
                <Text className="text-base font-bold text-brand-900">Total Amount</Text>
                <Text className="text-xl font-bold text-primary-700">{formatMoney(orderTotal)}</Text>
              </View>
              <ErrorBanner message={submitError} />
              <View className="gap-2 mt-1">
                <Button label="Submit Order" onPress={handleSubmit(onSubmit)} loading={isSubmitting} />
                <Button label="Cancel" variant="outline" onPress={onBack} />
              </View>
            </Card>
          </View>
        </View>
      ) : null}
    </Screen>
  );
}

function StepIndicator({ step }) {
  return (
    <View className="flex-row flex-wrap items-center gap-1.5">
      {STEP_LABELS.map((label, i) => (
        <View key={label} className="flex-row items-center gap-1.5">
          <View className={`w-5 h-5 rounded-full items-center justify-center ${i <= step ? "bg-primary-700" : "bg-brand-200"}`}>
            <Text className={`text-[10px] font-bold ${i <= step ? "text-white" : "text-brand-500"}`}>{i + 1}</Text>
          </View>
          <Text className={`text-xs font-semibold ${i === step ? "text-primary-700" : "text-brand-400"}`}>{label}</Text>
          {i < STEP_LABELS.length - 1 ? (
            <Ionicons name="chevron-forward" size={12} color={colors.brand[300]} />
          ) : null}
        </View>
      ))}
    </View>
  );
}

function SummaryField({ label, value }) {
  return (
    <View>
      <Text className="text-[10px] font-semibold text-brand-400 uppercase">{label}</Text>
      <Text className="text-sm font-semibold text-brand-900 mt-0.5">{value || "—"}</Text>
    </View>
  );
}

// Each item is delivered independently (see WaiterDashboardScreen.js and
// order.service.js's deliverOrderItem) — the order's own status badge is
// derived from all of them (created/preparing/partially_delivered/
// delivered) rather than following item delivery step by step, so a fresh
// item added after the rest were delivered correctly drops the order back
// to "partially_delivered". "Add More Items" and "Request Bill" stay
// available the whole time up to that point — requesting the bill is a
// separate, always-available, explicit waiter action (never triggered by
// item delivery) that locks the order and hands it to the manager's
// billing queue; see .claude/skills/restaurant-workflow.
function ExistingOrderView({ orderId, tableNumber, navigation }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const token = useAuthStore((s) => s.token);
  const [removingId, setRemovingId] = useState(null);
  const [deliveringItemId, setDeliveringItemId] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [connected, setConnected] = useState(false);
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [cancelPrompt, setCancelPrompt] = useState(null);
  const [addingItems, setAddingItems] = useState(false);

  const {
    data,
    setData,
    loading,
    error,
    refetch,
  } = useAsync(async () => {
    const { data } = await ordersApi.get(orderId);
    return data;
  }, [orderId]);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  // Live updates from other devices touching this same order (another
  // waiter, a manager) — no page refresh needed. See .claude/skills/socketio.
  useEffect(() => {
    if (!token) return undefined;
    const socket = io(SOCKET_URL, { auth: { channel: "dashboard", token } });
    const refreshIfThisOrder = (payload) => {
      if (payload?.orderId === orderId) refetch();
    };
    socket.on("connect", () => setConnected(true));
    socket.on("disconnect", () => setConnected(false));
    socket.on("order:updated", refreshIfThisOrder);
    socket.on("order:item-delivered", refreshIfThisOrder);
    socket.on("order:status-changed", refreshIfThisOrder);
    socket.on("order:bill-requested", refreshIfThisOrder);
    return () => socket.disconnect();
  }, [token, orderId, refetch]);

  const confirmAction = (title, message, options = {}) =>
    confirm({ title, message, ...options });

  async function handleRemoveItem(item) {
    let cancelQuantity = item.quantity;
    if (item.quantity > 1) {
      const result = await new Promise((resolve) => {
        setCancelPrompt({ item, resolve });
      });
      setCancelPrompt(null);
      if (!result) return;

      cancelQuantity = parseInt(result, 10);
      if (isNaN(cancelQuantity) || cancelQuantity < 1 || cancelQuantity > item.quantity) {
        toast.error("Invalid Quantity", `Enter a number between 1 and ${item.quantity}.`);
        return;
      }
    } else {
      const confirmed = await confirmAction(
        "Cancel Item",
        `Are you sure you want to cancel ${item.menuItemId?.name}?`,
        { confirmLabel: "Cancel Item", tone: "danger" }
      );
      if (!confirmed) return;
    }

    setRemovingId(item._id);
    setActionError(null);
    try {
      const { data: updated } = await ordersApi.removeItem(orderId, item._id, cancelQuantity);
      if (updated) setData(updated);
      setSelectedItemId(null);
      toast.success("Item Cancelled", `${item.menuItemId?.name ?? "Item"} cancelled.`);
    } catch (err) {
      try {
        const { data: latest } = await ordersApi.get(orderId);
        if (latest) {
          setData(latest);
          const updatedItem = latest.items?.find((i) => i._id === item._id);
          const wasCancelled =
            !updatedItem || updatedItem.status === "cancelled" || updatedItem.quantity < item.quantity;
          if (wasCancelled) {
            setSelectedItemId(null);
            toast.success("Item Cancelled", `${item.menuItemId?.name ?? "Item"} cancelled.`);
            return;
          }
        }
      } catch {
        // Ignore follow-up fetch error and surface the original message.
      }
      setActionError(err.message);
      toast.error("Cancel Failed", err.message);
    } finally {
      setRemovingId(null);
    }
  }

  async function handleDeliverItem(item) {
    const confirmed = await confirmAction("Deliver Item", `Mark ${item.menuItemId?.name} as delivered?`, {
      confirmLabel: "Deliver",
    });
    if (!confirmed) return;

    setDeliveringItemId(item._id);
    setActionError(null);
    try {
      await ordersApi.deliverItem(orderId, item._id);
      await refetch();
      toast.success("Item Delivered", `${item.menuItemId?.name ?? "Item"} marked delivered.`);
    } catch (err) {
      setActionError(err.message);
      toast.error("Deliver Failed", err.message);
    } finally {
      setDeliveringItemId(null);
    }
  }

  async function handleRequestBill() {
    const confirmed = await confirmAction("Request Bill", "Are you sure you want to request the bill for this table?", {
      confirmLabel: "Request Bill",
    });
    if (!confirmed) return;

    setStatusUpdating(true);
    setActionError(null);
    try {
      await ordersApi.requestBill(orderId);
      await refetch();
      toast.success("Bill Requested", "Order sent to the billing queue.");
    } catch (err) {
      setActionError(err.message);
      toast.error("Request Bill Failed", err.message);
    } finally {
      setStatusUpdating(false);
    }
  }

  if (loading) {
    return (
      <Screen>
        <LoadingIndicator />
      </Screen>
    );
  }
  if (error || !data) {
    return (
      <Screen>
        <ErrorBanner message={error ?? "Order not found"} />
      </Screen>
    );
  }

  const { order, items } = data;

  if (addingItems) {
    return (
      <AddOrderItemsView
        orderId={order._id}
        tableNumber={tableNumber ?? order.tableId?.tableNumber}
        onCancel={() => setAddingItems(false)}
        onDone={async () => {
          setAddingItems(false);
          await refetch();
        }}
      />
    );
  }

  const statusMeta = getOrderStatusMeta(order.status);
  const tableMeta = getTableStatusMeta("occupied");
  const billRequested = order.status === "waiting_for_billing";
  const orderLocked = billRequested || order.status === "closed";
  // Add More Items / Request Bill stay available up to the point billing is
  // requested — neither is gated on every item being delivered first.
  const canAddItems = !orderLocked;
  const canRequestBill = !orderLocked;

  const preparingCount = items.filter((item) => item.status === "preparing").length;
  const deliveredCount = items.filter((item) => item.status === "delivered").length;

  // Item-level actions (cancel / quantity / deliver) live outside the
  // Itemized List card — tapping a row just selects it, and the action bar
  // below the card acts on whichever item is selected. Both flags share the
  // same eligibility: locked once the order is billed/closed or the item is
  // already delivered/cancelled.
  function getItemFlags(item) {
    const eligible = canAddItems && item.status !== "delivered" && item.status !== "cancelled";
    return { editable: eligible, canDeliverThis: eligible };
  }
  const selectedItem = items.find((item) => item._id === selectedItemId) ?? null;
  const selectedFlags = selectedItem ? getItemFlags(selectedItem) : null;

  const activeItems = items.filter((item) => item.status !== "cancelled");
  const activeOrderTotal = activeItems.reduce(
    (sum, item) => sum + (item.subtotal ?? 0) + (item.parcelChargeSubtotal ?? 0),
    0
  );

  return (
    <Screen className="bg-[#fdf4eb]">
      <WaiterHeroBanner
        onBack={() => navigation.goBack()}
        title={
          (tableNumber ?? order.tableId?.tableNumber) === "parcel"
            ? "Parcel Order"
            : `Table ${tableNumber ?? order.tableId?.tableNumber}`
        }
        badge={<Badge label={tableMeta.label} tone={tableMeta.tone} />}
        subtitle={`${order.tableId?.capacity ? `${order.tableId.capacity} Seats · ` : ""}Server: ${order.waiterId?.name ?? "—"}`}
        right={
          <View
            className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full"
            style={{ backgroundColor: connected ? "#d1fae5" : "#f7e6d7" }}
          >
            <View
              className="w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: connected ? colors.success[600] : "#8c634d" }}
            />
            <Text
              className="text-xs font-bold"
              style={{ color: connected ? colors.success[700] : "#7a533e" }}
            >
              {connected ? "Live" : "Connecting…"}
            </Text>
          </View>
        }
        isMobile={isMobile}
      />

      {/* Stat cards */}
      <View className="flex-row flex-wrap gap-3 mb-5">
        <StatCard icon="receipt-outline" label="Items" value={items.filter(i => i.status !== "cancelled").length} tone="primary" />
        <StatCard icon="flame-outline" label="Preparing" value={preparingCount} tone="secondary" />
        <StatCard icon="checkmark-circle-outline" label="Delivered" value={deliveredCount} tone="success" />
        <StatCard icon="cash-outline" label="Order Total" value={formatMoney(activeOrderTotal)} tone="brand" />
      </View>

      <ErrorBanner message={actionError} />

      <View className="gap-5">
          <Card className="gap-3 rounded-2xl border-[#f0d9c5]">
            <View className="flex-row items-start justify-between">
              <Text className="text-base font-bold" style={{ color: "#2b1409" }}>Active Order</Text>
              <Text className="text-xs" style={{ color: "#8c634d" }}>
                Order #{order.orderNumber} · {formatTime(order.orderedAt)}
              </Text>
            </View>
            <View className="flex-row flex-wrap items-center justify-between gap-3">
              <View className="flex-row items-center gap-5 flex-wrap">
                <View className="flex-row items-center gap-2">
                  <Ionicons name="person-outline" size={14} color="#8c634d" />
                  <View>
                    <Text className="text-[10px] font-semibold uppercase" style={{ color: "#8c634d" }}>Customer</Text>
                    <Text className="text-sm font-semibold" style={{ color: "#2b1409" }}>{order.customerName ?? "—"}{order.seatNumber ? ` (Seat ${order.seatNumber})` : ""}</Text>
                  </View>
                </View>
              </View>
              <Pressable onPress={() => toast.info("Edit Details", "Coming soon.")}>
                <Text className="text-xs font-bold" style={{ color: "#c75410" }}>Edit Details</Text>
              </Pressable>
            </View>
          </Card>

          <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5]">
            <View
              className="flex-row items-center justify-between px-5 py-3.5 border-b flex-wrap gap-3"
              style={{ backgroundColor: "#fff9f3", borderBottomColor: "#f2e2d4" }}
            >
              <View className="flex-row items-center gap-2">
                <Ionicons name="receipt-outline" size={16} color="#e86f1f" />
                <Text className="text-base font-bold" style={{ color: "#2b1409" }}>Itemized List</Text>
                <Badge label={statusMeta.label} tone={statusMeta.tone} />
              </View>
              <Text className="text-xs font-semibold" style={{ color: "#8c634d" }}>
                {items.filter(i => i.status !== "cancelled").length} item{items.filter(i => i.status !== "cancelled").length === 1 ? "" : "s"}
              </Text>
            </View>

            <View className="px-5">
              {items.map((item, index) => {
                const itemMeta = getItemStatusMeta(item.status);
                const cancelled = item.status === "cancelled";
                const { editable, canDeliverThis } = getItemFlags(item);
                const actionable = editable || canDeliverThis;
                const isSelected = item._id === selectedItemId;
                return (
                  <Pressable
                    key={item._id}
                    disabled={!actionable}
                    onPress={() => setSelectedItemId((id) => (id === item._id ? null : item._id))}
                    className={`flex-row items-center py-3.5 px-2 -mx-2 rounded-lg ${
                      index > 0 ? "border-t border-brand-100" : ""
                    } ${isSelected ? "bg-primary-50" : ""}`}
                  >
                    <View className="w-11 h-11 rounded-lg bg-brand-100 items-center justify-center mr-3">
                      <Ionicons name="fast-food-outline" size={18} color={colors.brand[500]} />
                    </View>
                    <View className="flex-1 pr-2">
                      <View className="flex-row items-center gap-2 flex-wrap">
                        <Text
                          className={`text-sm font-semibold ${cancelled ? "text-brand-400 line-through" : "text-brand-900"}`}
                        >
                          {item.menuItemId?.name}
                        </Text>
                        <Badge label={itemMeta.label} tone={itemMeta.tone} />
                      </View>
                      {item.menuItemId?.description ? (
                        <Text className="text-xs text-brand-500 mt-0.5" numberOfLines={1}>
                          {item.menuItemId.description}
                        </Text>
                      ) : null}
                    </View>
                    <View className="items-end">
                      <Text className="text-xs text-brand-500">×{item.quantity}</Text>
                      <Text
                        className={`text-sm font-bold mt-1 ${cancelled ? "text-brand-400 line-through" : "text-primary-700"}`}
                      >
                        {formatMoney(item.subtotal)}
                      </Text>
                      {(item.parcelChargeSubtotal ?? 0) > 0 ? (
                        <Text
                          className={`text-[11px] font-semibold ${cancelled ? "text-brand-400 line-through" : "text-[#7a533e]"}`}
                        >
                          +{formatMoney(item.parcelChargeSubtotal)} parcel
                        </Text>
                      ) : null}
                    </View>
                    {actionable ? (
                      <Ionicons
                        name={isSelected ? "chevron-up" : "chevron-down"}
                        size={16}
                        color={colors.brand[400]}
                        style={{ marginLeft: 10 }}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>
          </Card>

          {/* Item actions live outside the card — acting on whichever row
              is selected above, rather than being embedded per-row. */}
          {selectedItem && selectedFlags && (selectedFlags.editable || selectedFlags.canDeliverThis) ? (
            <View className="rounded-xl border border-[#f5c299] bg-[#fff4e8] px-4 py-3.5 gap-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-semibold text-[#2b1409] flex-1 pr-2" numberOfLines={1}>
                  {selectedItem.menuItemId?.name}
                </Text>
                <Pressable onPress={() => setSelectedItemId(null)} hitSlop={8}>
                  <Ionicons name="close" size={16} color="#8c634d" />
                </Pressable>
              </View>
              <View className="flex-row items-center justify-end flex-wrap gap-2">
                {selectedFlags.editable ? (
                  <Button
                    label="Cancel Item"
                    variant="danger"
                    onPress={() => handleRemoveItem(selectedItem)}
                    loading={removingId === selectedItem._id}
                  />
                ) : null}
                {selectedFlags.canDeliverThis ? (
                  <Button
                    label="Deliver"
                    onPress={() => handleDeliverItem(selectedItem)}
                    loading={deliveringItemId === selectedItem._id}
                  />
                ) : null}
              </View>
            </View>
          ) : null}

          <View className="flex-row flex-wrap gap-2">
            {canAddItems ? (
              <Button
                label="Add More Items"
                variant="outline"
                onPress={() => setAddingItems(true)}
                className="flex-1"
              />
            ) : null}
            <Button
              label={billRequested ? "Bill Requested" : "Request Bill"}
              onPress={handleRequestBill}
              disabled={!canRequestBill}
              loading={statusUpdating}
              className="flex-1"
            />
          </View>
      </View>

      <CancelPromptModal
        visible={!!cancelPrompt}
        title="Cancel Item"
        message={`How many ${cancelPrompt?.item?.menuItemId?.name} to cancel? (Max: ${cancelPrompt?.item?.quantity})`}
        onCancel={() => cancelPrompt?.resolve(null)}
        onConfirm={(val) => cancelPrompt?.resolve(val)}
      />
    </Screen>
  );
}

// Adds items to an already-created order — the "Add More Items" action on
// ExistingOrderView. Only reachable while the order is not locked —
// items lock once preparing/billing starts (enforced server-side by
// order.service.js's assertItemsEditable).
function AddOrderItemsView({ orderId, tableNumber, onDone, onCancel }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const [quantities, setQuantities] = useState({});
  const [submitError, setSubmitError] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [menuQuery, setMenuQuery] = useState("");
  const [categoryId, setCategoryId] = useState(null);

  const { data, loading, error } = useAsync(async () => {
    const [{ data: categories }, { data: items }] = await Promise.all([
      categoriesApi.list(true),
      menuItemsApi.list({ availableOnly: true }),
    ]);
    return { categories, items };
  }, []);

  function updateQuantity(menuItemId, delta) {
    setQuantities((prev) => {
      const next = Math.max(0, (prev[menuItemId] ?? 0) + delta);
      return { ...prev, [menuItemId]: next };
    });
  }

  const selectedItems = useMemo(() => {
    if (!data?.items) return [];
    return data.items
      .filter((item) => (quantities[item._id] ?? 0) > 0)
      .map((item) => ({ item, quantity: quantities[item._id] }));
  }, [data?.items, quantities]);

  const isParcel = tableNumber === "parcel";
  const addItemsTotal = selectedItems.reduce((sum, { item, quantity }) => sum + item.price * quantity, 0);
  const addParcelTotal = isParcel
    ? selectedItems.reduce((sum, { item, quantity }) => sum + (item.parcelCharge ?? 0) * quantity, 0)
    : 0;
  const addTotal = addItemsTotal + addParcelTotal;

  const { filteredCategories, filteredItems } = useMemo(
    () => filterMenu(data?.categories, data?.items, menuQuery, categoryId),
    [data?.categories, data?.items, menuQuery, categoryId]
  );

  async function handleSubmit() {
    if (selectedItems.length === 0) {
      setSubmitError("Select at least one item");
      return;
    }
    setSubmitError(null);
    setSubmitting(true);
    try {
      await ordersApi.addItems(
        orderId,
        selectedItems.map(({ item, quantity }) => ({ menuItemId: item._id, quantity }))
      );
      await onDone();
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Screen className="bg-[#fdf4eb]">
      <WaiterHeroBanner
        onBack={onCancel}
        title={tableNumber === "parcel" ? "Parcel Order" : `Table ${tableNumber}`}
        subtitle="Add More Items — select items to add to the order."
        isMobile={isMobile}
      />

      {loading ? <LoadingIndicator /> : null}
      <ErrorBanner message={error} />
      {!loading && data?.categories.length === 0 ? (
        <Card className="rounded-2xl border-[#f0d9c5]">
          <EmptyState title="No menu items available" subtitle="Ask a manager to add items to the menu." />
        </Card>
      ) : null}

      <View className={isMobile ? "gap-5" : "flex-row flex-wrap gap-5"}>
        <View style={isMobile ? undefined : { flexGrow: 2, flexShrink: 1, flexBasis: 480 }}>
          <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5]">
            <View className="p-5 border-b" style={{ backgroundColor: "#fff9f3", borderBottomColor: "#f2e2d4" }}>
              <Text className="text-base font-bold mb-3" style={{ color: "#2b1409" }}>Select Items</Text>
              <MenuSearchFilter
                query={menuQuery}
                onQueryChange={setMenuQuery}
                categories={data?.categories}
                categoryId={categoryId}
                onCategoryChange={setCategoryId}
              />
            </View>
            <View className="p-5">
              <MenuItemPicker
                categories={filteredCategories}
                items={filteredItems}
                quantities={quantities}
                onChange={updateQuantity}
                isParcel={isParcel}
              />
            </View>
          </Card>
        </View>

        <View style={isMobile ? undefined : { flexGrow: 1, flexShrink: 1, flexBasis: 260 }}>
          <Card className="gap-3 rounded-2xl border-[#f0d9c5]">
            <Text className="text-sm font-bold" style={{ color: "#2b1409" }}>Selected Items</Text>
            {selectedItems.length === 0 ? (
              <Text className="text-sm text-brand-500">No items selected yet.</Text>
            ) : (
              <View className="gap-2">
                {selectedItems.map(({ item, quantity }) => (
                  <View key={item._id} className="flex-row items-center justify-between">
                    <Text className="text-sm text-brand-900 flex-1 pr-2" numberOfLines={1}>
                      {item.name} <Text className="text-brand-500">×{quantity}</Text>
                    </Text>
                    <Text className="text-sm font-semibold text-brand-900">{formatMoney(item.price * quantity)}</Text>
                  </View>
                ))}
              </View>
            )}
            {addParcelTotal > 0 ? (
              <View className="flex-row items-center justify-between pt-1">
                <Text className="text-xs font-semibold text-[#7a533e]">Parcel Charge</Text>
                <Text className="text-xs font-bold text-[#c75410]">+{formatMoney(addParcelTotal)}</Text>
              </View>
            ) : null}
            <Divider />
            <View className="flex-row items-center justify-between">
              <Text className="text-base font-bold text-brand-900">Total</Text>
              <Text className="text-xl font-bold text-primary-700">{formatMoney(addTotal)}</Text>
            </View>
            <ErrorBanner message={submitError} />
            <Button label="Add to Order" onPress={handleSubmit} loading={submitting} className="mt-1" />
          </Card>
        </View>
      </View>
    </Screen>
  );
}

function WaiterHeroBanner({ onBack, title, subtitle, badge, right, isMobile }) {
  return (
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
      <View className="flex-row flex-wrap items-center justify-between gap-3" style={{ zIndex: 2 }}>
        <View className="flex-row items-center gap-3 flex-1 min-w-[180px]">
          {onBack ? (
            <Pressable
              onPress={onBack}
              hitSlop={8}
              className="w-9 h-9 rounded-full items-center justify-center"
              style={{ backgroundColor: "#fde9d7" }}
            >
              <Ionicons name="arrow-back" size={18} color="#8a2e00" />
            </Pressable>
          ) : null}
          <View className="flex-1">
            <View className="flex-row items-center gap-2 flex-wrap">
              <Text className={`${isMobile ? "text-xl" : "text-2xl"} font-extrabold`} style={{ color: "#2b1409" }}>
                {title}
              </Text>
              {badge ?? null}
            </View>
            {subtitle ? (
              <Text className="text-xs mt-1" style={{ color: "#7a533e" }}>
                {subtitle}
              </Text>
            ) : null}
          </View>
        </View>
        {right ? <View>{right}</View> : null}
      </View>
    </View>
  );
}

const STAT_TONE = {
  brand: { circleBg: "#4a2411", wave: "#8c5332" },
  primary: { circleBg: "#e86f1f", wave: "#e86f1f" },
  secondary: { circleBg: "#3b1c0e", wave: "#6e3b22" },
  success: { circleBg: "#059669", wave: "#10b981" },
  danger: { circleBg: "#c43a3a", wave: "#e86f1f" },
};

function StatCard({ icon, label, value, tone = "brand" }) {
  const t = STAT_TONE[tone] ?? STAT_TONE.brand;
  return (
    <Card className="flex-1 min-w-[140px] p-4 rounded-2xl relative overflow-hidden border-[#f0d9c5]">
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
      </Text>
      <Text className="text-2xl font-extrabold" style={{ color: "#2b1409", zIndex: 2 }}>
        {value}
      </Text>
    </Card>
  );
}
