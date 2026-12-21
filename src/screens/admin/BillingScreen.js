import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, TextInput, ScrollView, Platform, Image, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { Screen, Card, Badge, LoadingIndicator, ErrorBanner, EmptyState, confirm, toast } from "../../components/ui";
import { useAsync } from "../../lib/useAsync";
import { ordersApi } from "../../api/orders.api";
import { reportsApi } from "../../api/reports.api";
import { categoriesApi } from "../../api/categories.api";
import { menuItemsApi } from "../../api/menuItems.api";
import { getKuralForOrder } from "../../lib/thirukkural";
import {
  getDefaultPrinterSettings,
  loadPrinterSettings,
  printReceipt,
  savePrinterSettings,
} from "../../lib/thermalPrinter";
import { PrinterSettingsModal } from "./PrinterSettingsModal";
import { GstSettingsModal, getDefaultGstSettings, loadGstSettings, saveGstSettings } from "./GstSettingsModal";
import { colors } from "../../theme/colors";

const STATUS_OPTIONS = [
  { value: "all", label: "Status: All" },
  { value: "waiting", label: "Waiting for Billing" },
];

function formatMoney(value) {
  return `₹${(value ?? 0).toFixed(2)}`;
}

function buildRevenuesCsv({ daily = [], monthly = [], totals = {} }) {
  const formatRow = (label, row) =>
    [
      label,
      row?.orderCount ?? 0,
      row?.totalMembers ?? 0,
      (row?.lunchRevenue ?? 0).toFixed(2),
      (row?.dinnerRevenue ?? 0).toFixed(2),
      (row?.totalRevenue ?? 0).toFixed(2),
    ].join(",");

  return [
    "DAILY REVENUE",
    "Date,Orders,Total Members,Lunch Revenue,Dinner Revenue,Total Revenue",
    ...daily.map((row) => formatRow(row.date, row)),
    "",
    "MONTHLY REVENUE",
    "Month,Orders,Total Members,Lunch Revenue,Dinner Revenue,Total Revenue",
    ...monthly.map((row) => formatRow(row.month, row)),
    "",
    "ALL TIME TOTAL",
    "Period,Orders,Total Members,Lunch Revenue,Dinner Revenue,Total Revenue",
    formatRow("All Time", totals),
  ].join("\n");
}

function formatBillDate(value) {
  if (!value) return "";
  return new Date(value).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

function formatBillTime(value) {
  if (!value) return "";
  return new Date(value).toLocaleTimeString(undefined, {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatRelativeTime(value) {
  if (!value) return "—";
  const diffMin = Math.max(1, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (diffMin < 60) return `${diffMin} min${diffMin === 1 ? "" : "s"} ago`;
  const diffHours = Math.round(diffMin / 60);
  return `${diffHours} hour${diffHours === 1 ? "" : "s"} ago`;
}

export function isCoolDrink(item, categoriesList = [], menuItemsList = []) {
  if (!item) return false;

  const rawMenuItem = item.menuItemId;
  const menuItemIdStr =
    typeof rawMenuItem === "object" && rawMenuItem !== null
      ? (rawMenuItem._id?.toString() || "")
      : (typeof rawMenuItem === "string" ? rawMenuItem : "");

  const fullMenuItem =
    (menuItemIdStr && Array.isArray(menuItemsList) ? menuItemsList.find((m) => m._id?.toString() === menuItemIdStr) : null) ||
    (typeof rawMenuItem === "object" ? rawMenuItem : null);

  // 1. Direct name match on common cool drink brands / keywords
  const itemName = (fullMenuItem?.name || rawMenuItem?.name || item.name || "").toLowerCase().trim();
  const drinkItemKeywords = [
    "sprite",
    "coke",
    "cocacola",
    "coca-cola",
    "coca cola",
    "pepsi",
    "fanta",
    "mirinda",
    "7up",
    "7-up",
    "7 up",
    "bovonto",
    "thums up",
    "thumps up",
    "mountain dew",
    "dew",
    "maaza",
    "slice",
    "frooti",
    "limca",
    "red bull",
    "sting",
    "water",
    "water bottle",
    "mineral water",
    "soda",
    "lime soda",
    "fresh lime",
    "mojito",
    "lassi",
    "milkshake",
    "shake",
    "juice",
    "juices",
    "cool drink",
    "cool drinks",
    "cold drink",
    "cold drinks",
    "cooldrink",
    "cooldrinks",
    "beverage",
    "beverages",
    "soft drink",
    "soft drinks",
    "drink",
    "drinks",
  ];

  if (drinkItemKeywords.some((kw) => itemName.includes(kw))) {
    return true;
  }

  // 2. Category match
  const categoryMap = new Map();
  if (Array.isArray(categoriesList)) {
    categoriesList.forEach((c) => {
      if (c && c._id && c.name) {
        categoryMap.set(c._id.toString(), c.name.toLowerCase().trim());
      }
    });
  }

  const rawCategories = [
    ...(fullMenuItem?.categoryIds || []),
    ...(typeof rawMenuItem === "object" && rawMenuItem?.categoryIds ? rawMenuItem.categoryIds : []),
  ];
  if (fullMenuItem?.categoryId) rawCategories.push(fullMenuItem.categoryId);
  if (typeof rawMenuItem === "object" && rawMenuItem?.categoryId) rawCategories.push(rawMenuItem.categoryId);

  const itemCategories = [];
  for (const cat of rawCategories) {
    if (typeof cat === "object" && cat !== null && cat.name) {
      itemCategories.push(cat.name.toLowerCase().trim());
    } else if (typeof cat === "string" || cat?._id) {
      const id = typeof cat === "string" ? cat : (cat._id?.toString() || cat.toString());
      const nameFromMap = categoryMap.get(id);
      if (nameFromMap) itemCategories.push(nameFromMap);
    }
  }

  const coolDrinkCategoryKeywords = [
    "cool drink",
    "cool drinks",
    "cold drink",
    "cold drinks",
    "cooldrink",
    "cooldrinks",
    "drinks",
    "drink",
    "beverage",
    "beverages",
    "soft drink",
    "soft drinks",
    "juice",
    "juices",
    "soda",
    "water",
  ];

  return itemCategories.some((catName) =>
    coolDrinkCategoryKeywords.some((kw) => catName.includes(kw))
  );
}

// Billing Management — the queue of delivered-but-unbilled orders (per the
// order lifecycle in restaurant-workflow skill: Delivered -> bill requested
// -> Manager generates bill -> Closed). Generating a bill is Manager-only
// at the API level (order.routes.js), and this screen is only wired into
// ManagerNavigator, not Admin's — see ManagerBillingStack.js.
export function BillingScreen() {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const isSplit = width >= 820;
  const [query, setQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedId, setSelectedId] = useState(null);
  const [billingId, setBillingId] = useState(null); // order currently mid-request ("Processing")
  const [billingPhase, setBillingPhase] = useState(null); // "printing" | "closing" | null
  const [printedKey, setPrintedKey] = useState(null);
  const [discount, setDiscount] = useState("0");
  const [printOrderNumber, setPrintOrderNumber] = useState("");
  const [printDate, setPrintDate] = useState("");
  const [printTime, setPrintTime] = useState("");
  const [printCustomerName, setPrintCustomerName] = useState("");
  const [orderDetail, setOrderDetail] = useState(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [billError, setBillError] = useState(null);
  const [exporting, setExporting] = useState(false);
  const [printerSettings, setPrinterSettings] = useState(() => getDefaultPrinterSettings());
  const [printerModalOpen, setPrinterModalOpen] = useState(false);
  const [gstSettings, setGstSettings] = useState(() => getDefaultGstSettings());
  const [gstModalOpen, setGstModalOpen] = useState(false);

  useEffect(() => {
    loadPrinterSettings().then(setPrinterSettings);
    loadGstSettings().then(setGstSettings);
  }, []);

  const {
    data,
    loading,
    error,
    refetch,
  } = useAsync(async () => {
    const [pending, dailySales, categories, menuItems] = await Promise.all([
      ordersApi.list({ status: "waiting_for_billing", limit: 50 }),
      reportsApi.dailySales(),
      categoriesApi.list().catch(() => ({ data: [] })),
      menuItemsApi.list().catch(() => ({ data: [] })),
    ]);
    return {
      pending: pending.data,
      dailySales: dailySales.data,
      categories: categories.data ?? [],
      menuItems: menuItems.data ?? [],
    };
  }, []);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  const pending = data?.pending ?? [];

  const filtered = useMemo(() => {
    return pending.filter((o) => {
      if (statusFilter === "waiting" && o._id === billingId) return false;
      if (query.trim()) {
        const q = query.trim().toLowerCase();
        const matches = o.orderNumber.toLowerCase().includes(q) || (o.customerName ?? "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
  }, [pending, query, statusFilter, billingId]);

  const selectedOrder = filtered.find((o) => o._id === selectedId) ?? filtered[0] ?? null;
  const kural = useMemo(() => getKuralForOrder(selectedOrder), [selectedOrder?._id, selectedOrder?.orderNumber]);

  useEffect(() => {
    if (!selectedOrder) {
      setOrderDetail(null);
      setPrintOrderNumber("");
      setPrintDate("");
      setPrintTime("");
      setPrintCustomerName("");
      return;
    }
    setDetailLoading(true);
    setBillError(null);
    setPrintedKey(null);
    setDiscount("0");
    ordersApi
      .get(selectedOrder._id)
      .then(({ data }) => {
        setOrderDetail(data);
        setPrintOrderNumber(data?.order?.orderNumber ?? "");
        setPrintDate(formatBillDate(data?.order?.orderedAt));
        setPrintTime(formatBillTime(data?.order?.orderedAt));
        setPrintCustomerName(data?.order?.customerName ?? "");
      })
      .catch((err) => setBillError(err.message))
      .finally(() => setDetailLoading(false));
  }, [selectedOrder?._id]);

  const confirmAction = (title, message, options = {}) =>
    confirm({ title, message, ...options });

  function buildCurrentReceiptPayload(discountValue = 0) {
    if (!orderDetail?.order) return null;
    const order = orderDetail.order;
    const gstRate = effectiveGstPct / 100;
    return {
      restaurantName: "INDRANI MESS\nSEAFOOD RESTAURANT",
      address: "7th cross, Bharathi Park Road, Saibaba Colony, Coimbatore",
      phone: "+91 9940250247",
      gstin: effectiveGstPct > 0 ? "33AGWPJ3247Q47Q1ZN" : "",
      tableLabel: order.tableId?.tableNumber === "parcel" ? "Parcel" : String(order.tableId?.tableNumber ?? "—"),
      // Use manually edited header fields for receipt printing only; database retains original values.
      orderNumber: printOrderNumber.trim().replace(/^#/, "") || order.orderNumber,
      customerName: printCustomerName.trim(),
      orderedAt: order.orderedAt,
      dateText: printDate.trim(),
      timeText: printTime.trim(),
      items: groupedItems.map((item) => {
        const isDrink = effectiveGstPct > 0 && isCoolDrink(item.itemRef || item, categoriesList, menuItemsList);
        const factor = effectiveGstPct > 0 && !isDrink ? 1 - gstRate : 1;
        return {
          name: item.name || "Deleted Item",
          quantity: item.quantity,
          baseUnitPrice: item.unitPrice * factor,
          baseSubtotal: item.subtotal * factor,
        };
      }),
      subtotal: billSubtotal,
      parcelCharge: activeParcelTotal,
      gstPercentage: effectiveGstPct,
      cgst: totalCgst,
      sgst: totalSgst,
      discount: discountValue,
      finalAmount: Math.max(0, activeOrderTotal - discountValue),
      kural,
    };
  }

  async function handleGenerateBill() {
    if (!selectedOrder) return;
    const billableTotal = orderDetail?.order?._id === selectedOrder._id ? activeOrderTotal : selectedOrder.totalAmount;
    if (discountValue > billableTotal) {
      setBillError("Discount cannot exceed the order total");
      return;
    }

    const shouldPrint = printerSettings.autoPrint !== false && !isAlreadyPrinted;
    if (shouldPrint && orderDetail?.order?._id !== selectedOrder._id) {
      setBillError("Bill details are still loading. Please wait and try again.");
      return;
    }

    const confirmMessage = isAlreadyPrinted
      ? "The bill was already printed. Close this order and free the table without reprinting?"
      : "Are you sure you want to close this order and free the table?";
    const confirmed = await confirmAction("Close Order", confirmMessage);
    if (!confirmed) return;

    const receiptPayload = buildCurrentReceiptPayload(discountValue);

    setBillError(null);
    setBillingId(selectedOrder._id);
    try {
      // Print BEFORE closing on the server so a printer or network print failure
      // never closes and removes an unprinted order from the billing queue.
      if (shouldPrint) {
        if (!receiptPayload) {
          throw new Error("Could not build receipt details for printing.");
        }
        setBillingPhase("printing");
        try {
          await printReceipt(receiptPayload, printerSettings);
        } catch (printErr) {
          setBillError(`Bill could not be printed, so the order was not closed: ${printErr.message}`);
          toast.error("Print Failed — Order Not Closed", printErr.message);
          return;
        }
        setPrintedKey(currentPrintKey);
      }

      setBillingPhase("closing");
      try {
        await ordersApi.generateBill(selectedOrder._id, discountValue, effectiveGstPct);
      } catch (closeErr) {
        // On low internet, the server may have closed the order before the
        // HTTP response returned — check once before asking the user to retry.
        try {
          const { data: latest } = await ordersApi.get(selectedOrder._id);
          if (latest?.order?.status === "closed") {
            setPrintedKey(null);
            setSelectedId(null);
            await refetch();
            return;
          }
        } catch {
          // Connection still unavailable; keep order open for manual retry.
        }
        const message =
          shouldPrint || isAlreadyPrinted
            ? `Bill was printed, but closing the order failed due to slow or unavailable internet. Tap "Close Order (Already Printed)" to retry without reprinting. (${closeErr.message})`
            : closeErr.message;
        setBillError(message);
        return;
      }

      setPrintedKey(null);
      setSelectedId(null);
      await refetch();
      toast.success("Bill Generated", shouldPrint ? "Receipt sent and order closed." : "Order closed.");
    } catch (err) {
      setBillError(err.message);
      toast.error("Billing Failed", err.message);
    } finally {
      setBillingId(null);
      setBillingPhase(null);
    }
  }

  async function handleReprintBill() {
    if (!selectedOrder) return;
    const receiptPayload = buildCurrentReceiptPayload(discountValue);
    if (!receiptPayload) return;
    setBillError(null);
    setBillingId(selectedOrder._id);
    setBillingPhase("printing");
    try {
      await printReceipt(receiptPayload, printerSettings);
      setPrintedKey(currentPrintKey);
      toast.success("Bill Reprinted", "Receipt sent to printer.");
    } catch (printErr) {
      setBillError(`Reprint failed: ${printErr.message}`);
      toast.error("Reprint Failed", printErr.message);
    } finally {
      setBillingId(null);
      setBillingPhase(null);
    }
  }

  async function handleExportRevenues() {
    if (Platform.OS !== "web") {
      toast.info("Export CSV", "CSV export is available from the web dashboard.");
      return;
    }
    setExporting(true);
    try {
      const { data: exportData } = await reportsApi.revenueExport();
      if (!exportData?.daily?.length) {
        toast.info("Export CSV", "No revenue records found to export.");
        return;
      }
      const csv = buildRevenuesCsv(exportData);
      const blob = new Blob([csv], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      const todayKey = new Date().toISOString().slice(0, 10);
      link.href = url;
      link.download = `revenues-${todayKey}.csv`;
      link.click();
      URL.revokeObjectURL(url);
      toast.success("CSV Exported", `Downloaded revenues-${todayKey}.csv`);
    } catch (err) {
      toast.error("Export Failed", err.message);
    } finally {
      setExporting(false);
    }
  }


  const categoriesList = data?.categories ?? [];
  const menuItemsList = data?.menuItems ?? [];
  const validItems = orderDetail ? orderDetail.items.filter((item) => item.status !== "cancelled") : [];

  // Consolidate identical items by menuItemId so each distinct item appears only once with combined quantity
  const groupedItems = useMemo(() => {
    const map = new Map();
    for (const item of validItems) {
      const id = (typeof item.menuItemId === "object" ? item.menuItemId?._id : item.menuItemId) || item.name || item._id;
      const key = String(id);
      if (map.has(key)) {
        const existing = map.get(key);
        existing.quantity += item.quantity;
        existing.subtotal += item.subtotal;
      } else {
        map.set(key, {
          _id: key,
          menuItemId: item.menuItemId,
          name: typeof item.menuItemId === "object" ? item.menuItemId?.name : item.name,
          unitPrice: item.unitPrice,
          quantity: item.quantity,
          subtotal: item.subtotal,
          itemRef: item,
        });
      }
    }
    return Array.from(map.values());
  }, [validItems]);

  const activeItemsTotal = validItems.reduce((sum, item) => sum + (item.subtotal ?? 0), 0);
  const activeParcelTotal = validItems.reduce((sum, item) => sum + (item.parcelChargeSubtotal ?? 0), 0);
  const activeOrderTotal = activeItemsTotal + activeParcelTotal;
  const effectiveGstPct = gstSettings.enabled ? Math.max(0, Number(gstSettings.percentage) || 0) : 0;
  const halfGstPct = effectiveGstPct > 0 ? Number((effectiveGstPct / 2).toFixed(2)) : 0;
  const gstRate = effectiveGstPct / 100;

  let taxableGross = 0;
  let exemptSubtotal = 0;
  if (effectiveGstPct > 0) {
    groupedItems.forEach((item) => {
      if (isCoolDrink(item.itemRef || item, categoriesList, menuItemsList)) {
        exemptSubtotal += item.subtotal;
      } else {
        taxableGross += item.subtotal;
      }
    });
  } else {
    exemptSubtotal = activeItemsTotal;
  }

  const totalCgst = effectiveGstPct > 0 ? Math.round(taxableGross * (gstRate / 2) * 100) / 100 : 0;
  const totalSgst = effectiveGstPct > 0 ? Math.round(taxableGross * (gstRate / 2) * 100) / 100 : 0;
  const taxableSubtotal = taxableGross - totalCgst - totalSgst;
  const billSubtotal = taxableSubtotal + exemptSubtotal;
  const discountValue = Number(discount) || 0;
  const finalAmount = orderDetail ? Math.max(0, activeOrderTotal - discountValue) : 0;
  const currentPrintKey = selectedOrder
    ? `${selectedOrder._id}:${activeParcelTotal}:${discountValue}:${effectiveGstPct}:${printOrderNumber}:${printDate}:${printTime}:${printCustomerName}`
    : null;
  const isAlreadyPrinted = Boolean(currentPrintKey && printedKey === currentPrintKey);
  const subtotalLabel = `Subtotal (${groupedItems.length} item${groupedItems.length === 1 ? "" : "s"})`;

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
          <View className={isMobile ? "w-full" : "flex-1 min-w-[200px]"}>
            <Text className={`${isMobile ? "text-xl" : "text-2xl"} font-extrabold`} style={{ color: "#2b1409" }}>
              Billing
            </Text>
            <Text className="text-sm mt-1" style={{ color: "#7a533e" }}>
              {pending.length === 0 ? "No tables waiting for billing." : "Tables ready to close."}
            </Text>
          </View>
          <View className="flex-row items-center gap-2 flex-wrap">
            <Pressable
              onPress={() => setGstModalOpen(true)}
              className="flex-row items-center gap-1.5 px-3.5 py-2.5 rounded-xl border active:opacity-90"
              style={
                effectiveGstPct > 0
                  ? { backgroundColor: "#fde9d7", borderColor: "#e86f1f" }
                  : { backgroundColor: "#ffffff", borderColor: "#e6cbb6" }
              }
            >
              <Ionicons name="calculator-outline" size={16} color="#c75410" />
              <Text className="text-sm font-semibold" style={{ color: "#8a2e00" }}>
                {effectiveGstPct > 0 ? `GST: ${effectiveGstPct}%` : "GST: Off"}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => setPrinterModalOpen(true)}
              className="flex-row items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-white border active:opacity-90"
              style={{ borderColor: "#e6cbb6" }}
            >
              <Ionicons name="print-outline" size={16} color="#4a2411" />
              <Text className="text-sm font-semibold" style={{ color: "#4a2411" }}>Printer Setup</Text>
            </Pressable>
            <Pressable
              onPress={handleExportRevenues}
              disabled={exporting}
              className={`flex-row items-center gap-1.5 px-3.5 py-2.5 rounded-xl active:opacity-90 ${exporting ? "opacity-60" : ""}`}
              style={{ backgroundColor: "#3b1c0e" }}
            >
              <Ionicons name="download-outline" size={16} color="#fff" />
              <Text className="text-sm font-semibold text-white">
                {exporting ? "Exporting..." : "Export CSV"}
              </Text>
            </Pressable>
          </View>
        </View>
      </View>

      {loading ? <LoadingIndicator /> : null}
      <ErrorBanner message={error} />

      {!loading && data ? (
        <>
          <View className="flex-row flex-wrap gap-3 mb-5">
            <StatCard
              icon="alert-circle-outline"
              label="Pending Bill Requests"
              value={pending.length}
              tone="primary"
            />
            <StatCard
              icon="receipt-outline"
              label="Bills Generated Today"
              value={data?.dailySales?.orderCount ?? 0}
              tone="secondary"
            />
            <StatCard
              icon="people-outline"
              label="Total Members"
              value={data?.dailySales?.totalMembers ?? 0}
              tone="success"
            />
            <StatCard
              icon="cash-outline"
              label="Today's Billing Revenue"
              value={formatMoney(data?.dailySales?.totalSales ?? 0)}
              tone="danger"
            />
            <StatCard
              icon="sunny-outline"
              label="Today's Lunch Revenue"
              value={formatMoney(data?.dailySales?.lunchSales ?? 0)}
              tone="brand"
            />
            <StatCard
              icon="moon-outline"
              label="Today's Dinner Revenue"
              value={formatMoney(data?.dailySales?.dinnerSales ?? 0)}
              tone="brand"
            />
          </View>

          <View className="flex-row flex-wrap gap-3 mb-5" style={{ zIndex: 20 }}>
            <View
              className={`${
                isMobile ? "w-full" : "flex-1 min-w-[200px]"
              } flex-row items-center gap-2 border border-brand-300 rounded-lg px-3.5 py-2.5 bg-white`}
            >
              <Ionicons name="search-outline" size={16} color={colors.brand[400]} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder="Order ID, Name..."
                placeholderTextColor={colors.brand[400]}
                className="flex-1 text-sm text-brand-900"
                style={{ outlineStyle: "none" }}
              />
            </View>
            <Dropdown value={statusFilter} onChange={setStatusFilter} options={STATUS_OPTIONS} />
            <Pressable
              onPress={refetch}
              className="flex-row items-center gap-1.5 px-3.5 py-2.5 rounded-xl active:opacity-90"
              style={{ backgroundColor: "#e86f1f" }}
            >
              <Ionicons name="refresh-outline" size={16} color="#fff" />
              <Text className="text-sm font-bold text-white">Refresh Queue</Text>
            </Pressable>
          </View>

          <View className={isSplit ? "flex-row gap-5" : "gap-5"}>
            {/* Queue */}
            <View style={isSplit ? { flexGrow: 2, flexShrink: 1, flexBasis: 480 } : undefined}>
              {filtered.length === 0 ? (
                <Card>
                  <EmptyState title="No pending bill requests" subtitle="Delivered orders awaiting billing will show up here." />
                </Card>
              ) : isMobile ? (
                <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5]">
                  {filtered.map((order, idx) => {
                    const isSelected = selectedOrder?._id === order._id;
                    const isBilling = billingId === order._id;
                    return (
                      <Pressable
                        key={order._id}
                        onPress={() => setSelectedId(order._id)}
                        className={`px-4 py-3 gap-1.5 ${idx > 0 ? "border-t border-brand-100" : ""}`}
                        style={isSelected ? { backgroundColor: "#fde9d7" } : undefined}
                      >
                        <View className="flex-row items-center justify-between gap-2">
                          <Text className="text-sm font-bold text-primary-700">#{order.orderNumber}</Text>
                          <Badge
                            label={isBilling ? "Processing" : "Waiting for Billing"}
                            tone={isBilling ? "warning" : "primary"}
                          />
                        </View>
                        <View className="flex-row items-center justify-between gap-2">
                          <Text className="text-sm font-semibold text-brand-900 flex-1" numberOfLines={1}>
                            {order.customerName ?? "—"}
                          </Text>
                          <Text className="text-sm font-bold text-brand-900">{formatMoney(order.totalAmount)}</Text>
                        </View>
                        <View className="flex-row items-center justify-between">
                          <Text className="text-xs text-brand-600">
                            {order.tableId?.tableNumber === "parcel" ? "Parcel" : (order.tableId?.tableNumber ?? "—")} ·{" "}
                            {order.waiterId?.name ?? "—"}
                          </Text>
                          <Text className="text-xs text-brand-500">{formatRelativeTime(order.orderedAt)}</Text>
                        </View>
                      </Pressable>
                    );
                  })}
                </Card>
              ) : (
                <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5]">
                  <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
                    <View className="w-full" style={{ flex: 1, minWidth: 700 }}>
                      <View className="flex-row px-4 py-3" style={{ backgroundColor: "#fdf4eb" }}>
                        <Text className="w-40 text-xs font-bold" style={{ color: "#7a533e" }}>REQUEST ID</Text>
                        <Text className="flex-1 text-xs font-bold" style={{ color: "#7a533e" }}>CUSTOMER</Text>
                        <Text className="w-28 text-xs font-bold" style={{ color: "#7a533e" }}>TABLE/WAITER</Text>
                        <Text className="w-24 text-xs font-bold" style={{ color: "#7a533e" }}>AMOUNT</Text>
                        <Text className="w-24 text-xs font-bold" style={{ color: "#7a533e" }}>TIME</Text>
                        <Text className="w-32 text-xs font-bold" style={{ color: "#7a533e" }}>STATUS</Text>
                      </View>
                      {filtered.map((order) => {
                        const isSelected = selectedOrder?._id === order._id;
                        const isBilling = billingId === order._id;
                        return (
                          <Pressable
                            key={order._id}
                            onPress={() => setSelectedId(order._id)}
                            className="flex-row items-center px-4 py-3 border-t border-brand-100"
                            style={isSelected ? { backgroundColor: "#fde9d7" } : undefined}
                          >
                            <View className="w-40 pr-2">
                              <Text className="text-sm font-bold text-primary-700" numberOfLines={1}>#{order.orderNumber}</Text>
                            </View>
                            <View className="flex-1 pr-2">
                              <Text className="text-sm font-semibold text-brand-900">{order.customerName ?? "—"}</Text>
                            </View>
                            <View className="w-28">
                              <Text className="text-xs font-semibold text-brand-700">
                                {order.tableId?.tableNumber === "parcel" ? "Parcel" : (order.tableId?.tableNumber ?? "—")}
                              </Text>
                              <Text className="text-xs text-brand-500 mt-0.5">{order.waiterId?.name ?? "—"}</Text>
                            </View>
                            <Text className="w-24 text-sm font-bold text-brand-900">{formatMoney(order.totalAmount)}</Text>
                            <Text className="w-24 text-xs text-brand-500">{formatRelativeTime(order.orderedAt)}</Text>
                            <View className="w-32">
                              <Badge
                                label={isBilling ? "Processing" : "Waiting for Billing"}
                                tone={isBilling ? "warning" : "primary"}
                              />
                            </View>
                          </Pressable>
                        );
                      })}
                    </View>
                  </ScrollView>
                </Card>
              )}
            </View>

            {/* Bill Preview */}
            <View style={isSplit ? { flexGrow: 1, flexShrink: 1, flexBasis: 300 } : undefined}>
              <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5]">
                <View className="px-5 py-3 flex-row items-center gap-2" style={{ backgroundColor: "#3b1c0e" }}>
                  <Ionicons name="document-text-outline" size={16} color="#f38a3d" />
                  <Text className="text-sm font-bold text-white">Bill Preview</Text>
                  {selectedOrder ? (
                    <Text className="text-xs font-semibold ml-auto" style={{ color: "#f38a3d" }}>
                      #{selectedOrder.orderNumber}
                    </Text>
                  ) : null}
                </View>

                {!selectedOrder ? (
                  <EmptyState title="No order selected" subtitle="Pick a request from the queue to preview its bill." />
                ) : detailLoading || !orderDetail ? (
                  <View className="p-5">
                    <LoadingIndicator />
                  </View>
                ) : (
                  <View className="p-4 gap-4">
                    {/* 80mm Receipt Preview matching printed bill */}
                    <View className="w-full max-w-[330px] self-center bg-white border border-brand-200 rounded-md px-4 pt-3 pb-2 shadow-sm">
                      <View className="items-center">
                        <Image
                          source={require("../../../assets/logo.png")}
                          style={{ width: 30, height: 23, marginBottom: 4 }}
                          resizeMode="contain"
                        />
                        <Text className="text-[13px] font-extrabold tracking-wide text-brand-900 text-center">
                          {"INDRANI MESS"}
                        </Text>
                        <Text className="text-[9px] font-extrabold tracking-wide text-brand-800 text-center">
                          {"SEAFOOD RESTAURANT"}
                        </Text>
                        <Text className="text-[11px] text-brand-700 text-center mt-0.5 leading-snug">
                          {"7th cross, Bharathi Park Road, Saibaba Colony,\n Coimbatore"}
                        </Text>
                        <Text className="text-[11px] text-brand-700 text-center mt-0.5">
                          {"Cell NO: +91 9940250247"}
                        </Text>
                        {effectiveGstPct > 0 ? (
                          <Text className="text-[11px] text-brand-800 text-center mt-0.5">
                            {"GST IN: 33AGWPJ3247Q47Q1ZN"}
                          </Text>
                        ) : null}
                      </View>

                      <View className="border-t border-dashed border-brand-400 my-2.5" />

                      <View className="gap-1.5">
                        <View className="flex-row items-center justify-between gap-2">
                          <Text className="text-[11px] text-brand-800">
                            Table:{" "}
                            <Text className="font-bold text-brand-900">
                              {orderDetail.order.tableId?.tableNumber === "parcel"
                                ? "Parcel"
                                : (orderDetail.order.tableId?.tableNumber ?? "—")}
                            </Text>
                          </Text>
                          <View className="flex-row items-center gap-1">
                            <Text className="text-[11px] text-brand-800">Order: #</Text>
                            <TextInput
                              value={printOrderNumber}
                              onChangeText={setPrintOrderNumber}
                              placeholder={orderDetail.order.orderNumber}
                              placeholderTextColor={colors.brand[400]}
                              className="w-24 text-right text-[11px] font-bold text-brand-900 border border-brand-300 rounded px-1.5 py-0.5"
                              style={{ outlineStyle: "none" }}
                            />
                          </View>
                        </View>
                        <View className="flex-row flex-wrap items-center justify-between gap-2">
                          <View className="flex-row items-center gap-1">
                            <Text className="text-[11px] text-brand-800">Date:</Text>
                            <TextInput
                              value={printDate}
                              onChangeText={setPrintDate}
                              placeholder={formatBillDate(orderDetail.order.orderedAt)}
                              placeholderTextColor={colors.brand[400]}
                              className="w-24 text-[11px] text-brand-900 border border-brand-300 rounded px-1.5 py-0.5"
                              style={{ outlineStyle: "none" }}
                            />
                          </View>
                          <View className="flex-row items-center gap-1">
                            <Text className="text-[11px] text-brand-800">Time:</Text>
                            <TextInput
                              value={printTime}
                              onChangeText={setPrintTime}
                              placeholder={formatBillTime(orderDetail.order.orderedAt)}
                              placeholderTextColor={colors.brand[400]}
                              className="w-20 text-right text-[11px] text-brand-900 border border-brand-300 rounded px-1.5 py-0.5"
                              style={{ outlineStyle: "none" }}
                            />
                          </View>
                        </View>
                        <View className="flex-row items-center justify-between gap-2">
                          <Text className="text-[11px] text-brand-800">Customer:</Text>
                          <TextInput
                            value={printCustomerName}
                            onChangeText={setPrintCustomerName}
                            placeholder="Optional"
                            placeholderTextColor={colors.brand[400]}
                            className="flex-1 text-right text-[11px] font-semibold text-brand-900 border border-brand-300 rounded px-1.5 py-0.5"
                            style={{ outlineStyle: "none" }}
                          />
                        </View>
                        <Text className="text-[10px] text-brand-500">
                          Edited details apply to printed bill only.
                        </Text>
                      </View>

                      {/* Bill Items Table */}
                      <View className="mt-2.5">
                        <View className="flex-row items-center py-1.5 border-y border-brand-900">
                          <Text className="flex-1 text-[10px] font-bold text-brand-900 uppercase">ITEM</Text>
                          <Text className="w-9 text-[10px] font-bold text-brand-900 text-center uppercase">QTY</Text>
                          <Text className="w-14 text-[10px] font-bold text-brand-900 text-right uppercase">PRICE</Text>
                          <Text className="w-16 text-[10px] font-bold text-brand-900 text-right uppercase">AMOUNT</Text>
                        </View>

                        <View className="gap-1.5 py-2">
                          {groupedItems.map((item) => {
                            const isDrink =
                              effectiveGstPct > 0 && isCoolDrink(item.itemRef || item, categoriesList, menuItemsList);
                            const factor = effectiveGstPct > 0 && !isDrink ? 1 - gstRate : 1;
                            const baseUnitPrice = item.unitPrice * factor;
                            const baseSubtotal = item.subtotal * factor;
                            return (
                              <View key={item._id} className="flex-row items-start">
                                <View className="flex-1 pr-1.5">
                                  <Text className="text-[11px] font-medium text-brand-900 leading-tight">
                                    {item.name || "Deleted Item"}
                                  </Text>
                                </View>
                                <Text className="w-9 text-[11px] font-semibold text-brand-900 text-center font-mono">
                                  {item.quantity}
                                </Text>
                                <Text className="w-14 text-[11px] text-brand-800 text-right font-mono">
                                  {baseUnitPrice.toFixed(2)}
                                </Text>
                                <Text className="w-16 text-[11px] font-semibold text-brand-900 text-right font-mono">
                                  {baseSubtotal.toFixed(2)}
                                </Text>
                              </View>
                            );
                          })}
                        </View>
                      </View>

                      <View className="border-t border-dashed border-brand-400 my-2" />

                      <View className="gap-1">
                        {activeParcelTotal > 0 ? (
                          <View className="flex-row justify-between">
                            <Text className="text-[11px] text-brand-800">Parcel Charge</Text>
                            <Text className="text-[11px] font-semibold text-brand-900 font-mono">
                              {formatMoney(activeParcelTotal)}
                            </Text>
                          </View>
                        ) : null}
                        {effectiveGstPct > 0 ? (
                          <>
                            <View className="flex-row justify-between">
                              <Text className="text-[11px] text-brand-800">Subtotal</Text>
                              <Text className="text-[11px] text-brand-900 font-mono">{formatMoney(billSubtotal)}</Text>
                            </View>
                            <View className="flex-row justify-between">
                              <Text className="text-[11px] text-brand-800">CGST ({halfGstPct}%)</Text>
                              <Text className="text-[11px] text-brand-900 font-mono">{formatMoney(totalCgst)}</Text>
                            </View>
                            <View className="flex-row justify-between">
                              <Text className="text-[11px] text-brand-800">SGST ({halfGstPct}%)</Text>
                              <Text className="text-[11px] text-brand-900 font-mono">{formatMoney(totalSgst)}</Text>
                            </View>
                          </>
                        ) : null}
                        <View className="flex-row items-center justify-between">
                          <Text className="text-[11px] text-brand-800">Discount</Text>
                          <TextInput
                            value={discount}
                            onChangeText={setDiscount}
                            keyboardType="decimal-pad"
                            className="w-20 text-right text-[11px] font-mono text-brand-900 border border-brand-300 rounded px-1.5 py-0.5"
                            style={{ outlineStyle: "none" }}
                          />
                        </View>
                        <ErrorBanner message={billError} />
                        <View className="flex-row justify-between py-1.5 mt-1 border-y border-brand-900">
                          <Text className="text-sm font-extrabold text-brand-900">GRAND TOTAL</Text>
                          <Text className="text-sm font-extrabold text-brand-900 font-mono">
                            {formatMoney(finalAmount)}
                          </Text>
                        </View>

                        <View className="pt-2 mt-1.5 border-t border-dashed border-brand-400 gap-1">
                          {kural ? (
                            <View className="items-start gap-1">
                              <Text className="text-[9px] font-bold text-brand-600 text-center self-center">
                                திருக்குறள் ({kural.Number})
                              </Text>
                              <Text
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                className="font-bold text-brand-900 text-left"
                                style={{ fontSize: 9.5, ...(Platform.OS === "web" ? { whiteSpace: "nowrap" } : {}) }}
                              >
                                {kural.Line1}
                              </Text>
                              <Text
                                numberOfLines={1}
                                adjustsFontSizeToFit
                                className="font-bold text-brand-900 text-left"
                                style={{ fontSize: 9.5, ...(Platform.OS === "web" ? { whiteSpace: "nowrap" } : {}) }}
                              >
                                {kural.Line2}
                              </Text>
                              {kural.sp || kural.mv ? (
                                <Text className="text-[9px] font-bold text-brand-900 text-left italic mt-0.5">
                                  "{kural.sp || kural.mv}"
                                </Text>
                              ) : null}
                            </View>
                          ) : null}
                          <Text className="text-[11px] font-bold text-brand-900 text-center mt-1 self-center">
                            நன்றி! மீண்டும் வருக!
                          </Text>
                        </View>
                      </View>
                    </View>



                    <View className="gap-2">
                      <Pressable
                        onPress={handleGenerateBill}
                        disabled={billingId === selectedOrder._id}
                        className={`flex-row items-center justify-center gap-2 rounded-xl py-3 active:opacity-90 ${billingId === selectedOrder._id ? "opacity-50" : ""
                          }`}
                        style={{ backgroundColor: "#e86f1f" }}
                      >
                        <Ionicons name="receipt-outline" size={16} color="#fff" />
                        <Text className="text-sm font-bold text-white">
                          {billingId === selectedOrder._id
                            ? billingPhase === "printing"
                              ? "Printing Bill..."
                              : "Closing Order..."
                            : isAlreadyPrinted
                              ? "Close Order (Already Printed)"
                              : "Generate Bill"}
                        </Text>
                      </Pressable>
                      {isAlreadyPrinted ? (
                        <Pressable
                          onPress={handleReprintBill}
                          disabled={billingId === selectedOrder._id}
                          className={`flex-row items-center justify-center gap-2 border border-brand-300 bg-white active:bg-brand-50 rounded-lg py-2.5 ${billingId === selectedOrder._id ? "opacity-50" : ""
                            }`}
                        >
                          <Ionicons name="print-outline" size={16} color={colors.primary[700]} />
                          <Text className="text-sm font-semibold text-primary-700">Reprint Bill</Text>
                        </Pressable>
                      ) : null}
                    </View>
                  </View>
                )}
              </Card>
            </View>
          </View>
        </>
      ) : null}

      <PrinterSettingsModal
        visible={printerModalOpen}
        settings={printerSettings}
        onClose={() => setPrinterModalOpen(false)}
        onSave={async (next) => {
          setPrinterSettings(next);
          await savePrinterSettings(next);
          toast.success("Printer Settings Saved");
        }}
      />

      <GstSettingsModal
        visible={gstModalOpen}
        settings={gstSettings}
        onClose={() => setGstModalOpen(false)}
        onSave={async (next) => {
          setGstSettings(next);
          await saveGstSettings(next);
          toast.success("GST Settings Saved");
        }}
      />
    </Screen>
  );
}

const STAT_TONE = {
  brand: { circleBg: "#4a2411", wave: "#8c5332" },
  primary: { circleBg: "#e86f1f", wave: "#e86f1f" },
  secondary: { circleBg: "#3b1c0e", wave: "#6e3b22" },
  success: { circleBg: "#059669", wave: "#10b981" },
  danger: { circleBg: "#d96317", wave: "#d96317" },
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

function Dropdown({ value, onChange, options }) {
  const [open, setOpen] = useState(false);
  const selected = options.find((o) => o.value === value);

  return (
    <View style={{ position: "relative", zIndex: open ? 50 : 1 }}>
      <Pressable
        onPress={() => setOpen((o) => !o)}
        className="flex-row items-center gap-2 px-3.5 py-2.5 rounded-lg border border-brand-300 bg-white"
      >
        <Text className="text-sm text-brand-700">{selected?.label}</Text>
        <Ionicons name={open ? "chevron-up" : "chevron-down"} size={14} color={colors.brand[500]} />
      </Pressable>
      {open ? (
        <View
          className="absolute top-12 left-0 bg-white border border-brand-200 rounded-lg shadow-lg min-w-[180px]"
          style={{ zIndex: 50 }}
        >
          {options.map((opt) => (
            <Pressable
              key={opt.value}
              onPress={() => {
                onChange(opt.value);
                setOpen(false);
              }}
              className="px-4 py-2.5"
            >
              <Text className="text-sm text-brand-700">{opt.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}
