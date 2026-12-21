import { useEffect, useMemo, useState } from "react";
import { View, Text, Pressable } from "react-native";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ionicons } from "@expo/vector-icons";
import { io } from "socket.io-client";
import { Badge, Button, TextField, LoadingIndicator, ErrorBanner, CancelPromptModal, confirm, toast } from "../../components/ui";
import { useAsync } from "../../lib/useAsync";
import { useAuthStore } from "../../stores/authStore";
import { SOCKET_URL } from "../../lib/env";
import { ordersApi } from "../../api/orders.api";
import { categoriesApi } from "../../api/categories.api";
import { menuItemsApi } from "../../api/menuItems.api";
import { getOrderStatusMeta, getItemStatusMeta } from "../../theme/status";
import { colors } from "../../theme/colors";
import { MenuItemPicker, MenuSearchFilter, filterMenu } from "./MenuItemPicker";

function formatMoney(value) {
  return `₹${(value ?? 0).toFixed(2)}`;
}

function getItemFlags(item, canAddItems) {
  const eligible = canAddItems && item.status !== "delivered" && item.status !== "cancelled";
  return { editable: eligible, canDeliverThis: eligible };
}

// Everything OrderDetailScreen's "existing order" view could do, minus the
// full-page chrome (header/back arrow/stat cards) — rendered straight inside
// a WaiterTablesScreen row so managing an order never leaves that page. See
// .claude/skills/restaurant-workflow for the status/action rules this
// mirrors.
export function InlineOrderManager({ orderId, onChanged }) {
  const token = useAuthStore((s) => s.token);
  const [removingId, setRemovingId] = useState(null);
  const [deliveringItemId, setDeliveringItemId] = useState(null);
  const [statusUpdating, setStatusUpdating] = useState(false);
  const [actionError, setActionError] = useState(null);
  const [selectedItemId, setSelectedItemId] = useState(null);
  const [addingItems, setAddingItems] = useState(false);
  const [cancelPrompt, setCancelPrompt] = useState(null);

  const { data, setData, loading, error, refetch } = useAsync(async () => {
    const { data } = await ordersApi.get(orderId);
    return data;
  }, [orderId]);

  useEffect(() => {
    if (!token) return undefined;
    const socket = io(SOCKET_URL, { auth: { channel: "dashboard", token } });
    const refreshIfThisOrder = (payload) => {
      if (payload?.orderId === orderId) refetch();
    };
    socket.on("order:updated", refreshIfThisOrder);
    socket.on("order:item-delivered", refreshIfThisOrder);
    socket.on("order:status-changed", refreshIfThisOrder);
    socket.on("order:bill-requested", refreshIfThisOrder);
    return () => socket.disconnect();
  }, [token, orderId, refetch]);

  async function afterMutate() {
    await refetch();
    onChanged?.();
  }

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
      onChanged?.();
      toast.success("Item Cancelled", `${item.menuItemId?.name ?? "Item"} cancelled.`);
    } catch (err) {
      // Sync with server in case the cancel succeeded before a post-save or network error.
      try {
        const { data: latest } = await ordersApi.get(orderId);
        if (latest) {
          setData(latest);
          onChanged?.();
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
      await afterMutate();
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
      await afterMutate();
      toast.success("Bill Requested", "Order sent to the billing queue.");
    } catch (err) {
      setActionError(err.message);
      toast.error("Request Bill Failed", err.message);
    } finally {
      setStatusUpdating(false);
    }
  }

  if (loading && !data) return <LoadingIndicator />;
  if (error || !data) return <ErrorBanner message={error ?? "Order not found"} />;

  if (addingItems) {
    return (
      <InlineAddItemsForm
        orderId={orderId}
        isParcel={data?.order?.tableId?.tableNumber === "parcel"}
        onCancel={() => setAddingItems(false)}
        onDone={async () => {
          setAddingItems(false);
          await afterMutate();
        }}
      />
    );
  }

  const { order, items } = data;
  const statusMeta = getOrderStatusMeta(order.status);
  const billRequested = order.status === "waiting_for_billing";
  const orderLocked = billRequested || order.status === "closed";
  const canAddItems = !orderLocked;
  const canRequestBill = !orderLocked;

  const selectedItem = items.find((i) => i._id === selectedItemId) ?? null;
  const selectedFlags = selectedItem ? getItemFlags(selectedItem, canAddItems) : null;
  const activeItems = items.filter((i) => i.status !== "cancelled");
  const activeItemsTotal = activeItems.reduce((sum, i) => sum + (i.subtotal ?? 0), 0);
  const activeParcelTotal = activeItems.reduce((sum, i) => sum + (i.parcelChargeSubtotal ?? 0), 0);
  const activeOrderTotal = activeItemsTotal + activeParcelTotal;

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between flex-wrap gap-2">
        <View className="flex-row items-center gap-2">
          <Text className="text-sm font-bold text-[#c75410]">#{order.orderNumber}</Text>
          <Badge label={statusMeta.label} tone={statusMeta.tone} />
        </View>
        <Text className="text-xs text-[#8c634d]">
          {order.customerName ?? "—"}
          {order.seatNumber ? ` (Seat ${order.seatNumber})` : ""} · {items.filter(i => i.status !== "cancelled").length} item{items.filter(i => i.status !== "cancelled").length === 1 ? "" : "s"}
        </Text>
      </View>

      <ErrorBanner message={actionError} />

      <View className="rounded-xl border border-[#f0d9c5] bg-white overflow-hidden">
        {items.map((item, index) => {
          const itemMeta = getItemStatusMeta(item.status);
          const cancelled = item.status === "cancelled";
          const { editable, canDeliverThis } = getItemFlags(item, canAddItems);
          const actionable = editable || canDeliverThis;
          const isSelected = item._id === selectedItemId;
          return (
            <Pressable
              key={item._id}
              disabled={!actionable}
              onPress={() => setSelectedItemId((id) => (id === item._id ? null : item._id))}
              className={`flex-row items-center px-3 py-2.5 ${index > 0 ? "border-t border-[#f2e2d4]" : ""} ${
                isSelected ? "bg-[#fde9d7]/60" : ""
              }`}
            >
              <View className="flex-1 pr-2">
                <View className="flex-row items-center gap-1.5 flex-wrap">
                  <Text
                    className={`text-sm font-semibold ${cancelled ? "text-[#b08d77] line-through" : "text-[#2b1409]"}`}
                  >
                    {item.menuItemId?.name}
                  </Text>
                  <Badge label={itemMeta.label} tone={itemMeta.tone} />
                </View>
              </View>
              <Text className="text-xs text-[#8c634d] mr-2">×{item.quantity}</Text>
              <Text className={`text-sm font-bold ${cancelled ? "text-[#b08d77] line-through" : "text-[#c75410]"}`}>
                {formatMoney(item.subtotal)}
              </Text>
              {actionable ? (
                <Ionicons
                  name={isSelected ? "chevron-up" : "chevron-down"}
                  size={14}
                  color="#8c634d"
                  style={{ marginLeft: 8 }}
                />
              ) : null}
            </Pressable>
          );
        })}
      </View>

      {selectedItem && selectedFlags && (selectedFlags.editable || selectedFlags.canDeliverThis) ? (
        <View className="rounded-xl border border-[#f5c299] bg-[#fff4e8] px-3 py-3 gap-2.5">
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
          <Button label="Add More Items" variant="outline" onPress={() => setAddingItems(true)} className="flex-1" />
        ) : null}
        <Button
          label={billRequested ? "Bill Requested" : "Request Bill"}
          onPress={handleRequestBill}
          disabled={!canRequestBill}
          loading={statusUpdating}
          className="flex-1"
        />
      </View>

      {activeParcelTotal > 0 ? (
        <View className="flex-row items-center justify-between pt-1">
          <Text className="text-xs font-semibold text-[#7a533e]">Parcel Charge</Text>
          <Text className="text-xs font-bold text-[#c75410]">+{formatMoney(activeParcelTotal)}</Text>
        </View>
      ) : null}

      <View className="flex-row items-center justify-between pt-2 border-t border-[#f2e2d4]">
        <Text className="text-sm font-semibold text-[#2b1409]">Total</Text>
        <Text className="text-base font-bold text-[#c75410]">{formatMoney(activeOrderTotal)}</Text>
      </View>
      
      <CancelPromptModal
        visible={!!cancelPrompt}
        title="Cancel Item"
        message={`How many ${cancelPrompt?.item?.menuItemId?.name} to cancel? (Max: ${cancelPrompt?.item?.quantity})`}
        onCancel={() => cancelPrompt?.resolve(null)}
        onConfirm={(val) => cancelPrompt?.resolve(val)}
      />
    </View>
  );
}

// The menu picker from AddOrderItemsScreen, inlined the same way — adding
// items to an in-progress order without navigating to its own screen.
function InlineAddItemsForm({ orderId, isParcel = false, onDone, onCancel }) {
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
      onDone();
    } catch (err) {
      setSubmitError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-sm font-semibold text-[#2b1409]">Add More Items</Text>
        <Pressable onPress={onCancel} hitSlop={8}>
          <Ionicons name="close" size={18} color="#8c634d" />
        </Pressable>
      </View>
      {loading ? <LoadingIndicator /> : null}
      <ErrorBanner message={error} />
      {data ? (
        <>
          <MenuSearchFilter
            query={menuQuery}
            onQueryChange={setMenuQuery}
            categories={data.categories}
            categoryId={categoryId}
            onCategoryChange={setCategoryId}
          />
          <MenuItemPicker
            categories={filteredCategories}
            items={filteredItems}
            quantities={quantities}
            onChange={updateQuantity}
            isParcel={isParcel}
          />
          {addParcelTotal > 0 ? (
            <View className="flex-row items-center justify-between pt-1">
              <Text className="text-xs font-semibold text-[#7a533e]">Parcel Charge</Text>
              <Text className="text-xs font-bold text-[#c75410]">+{formatMoney(addParcelTotal)}</Text>
            </View>
          ) : null}
          <View className="flex-row items-center justify-between pt-2 border-t border-[#f2e2d4]">
            <Text className="text-sm font-semibold text-[#2b1409]">Total</Text>
            <Text className="text-base font-bold text-[#c75410]">{formatMoney(addTotal)}</Text>
          </View>
          <ErrorBanner message={submitError} />
          <View className="flex-row gap-2">
            <Button label="Cancel" variant="outline" onPress={onCancel} className="flex-1" />
            <Button label="Add to Order" onPress={handleSubmit} loading={submitting} className="flex-1" />
          </View>
        </>
      ) : null}
    </View>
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

// The Customer Details -> Select Items -> Submit builder from
// NewOrderScreen's new-order mode, inlined into a table row — seating a
// table (or adding another customer to one already occupied) never
// navigates to its own screen either.
export function InlineNewOrderForm({ tableId, isParcel = false, onCreated, onCancel }) {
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

  async function onSubmit(customer) {
    if (selectedItems.length === 0) {
      setSubmitError("Select at least one item");
      return;
    }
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
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Text className="text-sm font-semibold text-[#2b1409]">
          {step === 0 ? "Customer Details" : "Select Items"}
        </Text>
        <Pressable onPress={onCancel} hitSlop={8}>
          <Ionicons name="close" size={18} color="#8c634d" />
        </Pressable>
      </View>

      {loading ? <LoadingIndicator /> : null}
      <ErrorBanner message={error} />

      {step === 0 ? (
        <View className="gap-3">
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
          <Button label="Next: Select Items" onPress={goToMenu} />
        </View>
      ) : null}

      {step === 1 ? (
        <View className="gap-3">
          <MenuSearchFilter
            query={menuQuery}
            onQueryChange={setMenuQuery}
            categories={data?.categories}
            categoryId={categoryId}
            onCategoryChange={setCategoryId}
          />
          <MenuItemPicker
            categories={filteredCategories}
            items={filteredItems}
            quantities={quantities}
            onChange={updateQuantity}
            isParcel={isParcel}
          />
          {parcelTotal > 0 ? (
            <View className="flex-row items-center justify-between pt-1">
              <Text className="text-xs font-semibold text-[#7a533e]">Parcel Charge</Text>
              <Text className="text-xs font-bold text-[#c75410]">+{formatMoney(parcelTotal)}</Text>
            </View>
          ) : null}
          <View className="flex-row items-center justify-between pt-2 border-t border-[#f2e2d4]">
            <Text className="text-xs text-[#8c634d]">
              {selectedItems.length} item{selectedItems.length === 1 ? "" : "s"} · {totalQuantity} qty
            </Text>
            <Text className="text-base font-bold text-[#c75410]">{formatMoney(orderTotal)}</Text>
          </View>
          <ErrorBanner message={submitError} />
          <View className="flex-row gap-2">
            <Button label="Back" variant="outline" onPress={() => setStep(0)} className="flex-1" />
            <Button label="Submit Order" onPress={handleSubmit(onSubmit)} loading={isSubmitting} className="flex-1" />
          </View>
        </View>
      ) : null}
    </View>
  );
}
