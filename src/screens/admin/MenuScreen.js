import { useCallback, useEffect, useMemo, useState } from "react";
import { View, Text, Pressable, TextInput, ScrollView, Switch, Platform, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { Screen, Card, Badge, LoadingIndicator, ErrorBanner, EmptyState, confirm, toast } from "../../components/ui";
import { useAsync } from "../../lib/useAsync";
import { categoriesApi } from "../../api/categories.api";
import { menuItemsApi } from "../../api/menuItems.api";
import { colors } from "../../theme/colors";
import { AddCategoryCard } from "./AddCategoryCard";
import { EditCategoryCard } from "./EditCategoryCard";
import { AddMenuItemCard } from "./AddMenuItemCard";
import { EditMenuItemCard } from "./EditMenuItemCard";

const PAGE_SIZE = 10;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

const SORT_OPTIONS = [
  { value: "price-asc", label: "Sort by: Price (Low-High)" },
  { value: "price-desc", label: "Sort by: Price (High-Low)" },
  { value: "name-asc", label: "Sort by: Name (A-Z)" },
];

function formatMoney(value) {
  return `₹${(value ?? 0).toFixed(2)}`;
}

export function MenuScreen({ navigation, route }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const [itemQuery, setItemQuery] = useState("");
  const [itemCategoryFilter, setItemCategoryFilter] = useState("all");
  const [itemSort, setItemSort] = useState("price-asc");
  const [itemPage, setItemPage] = useState(1);

  const [addCategoryOpen, setAddCategoryOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState(null);
  const [addItemOpen, setAddItemOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [actionError, setActionError] = useState(null);

  const {
    data,
    loading,
    error,
    refetch,
  } = useAsync(async () => {
    const [{ data: categories }, { data: items }] = await Promise.all([categoriesApi.list(), menuItemsApi.list()]);
    return { categories, items };
  }, []);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  useFocusEffect(
    useCallback(() => {
      if (route?.params?.openAddItem) {
        setAddItemOpen(true);
        navigation.setParams({ openAddItem: undefined });
      }
    }, [route?.params?.openAddItem, navigation])
  );

  const categories = data?.categories ?? [];
  const items = data?.items ?? [];
  const categoryById = useMemo(() => new Map(categories.map((c) => [c._id, c.name])), [categories]);

  const stats = useMemo(() => {
    const now = Date.now();
    const recentCategories = categories.filter((c) => now - new Date(c.createdAt).getTime() < SEVEN_DAYS_MS).length;
    const available = items.filter((i) => i.isAvailable).length;
    const unavailable = items.length - available;
    return {
      totalCategories: categories.length,
      recentCategories,
      totalItems: items.length,
      available,
      unavailable,
      availablePct: items.length ? Math.round((available / items.length) * 100) : 0,
    };
  }, [categories, items]);

  const categoryOptions = useMemo(
    () => [{ value: "all", label: "All Categories" }, ...categories.map((c) => ({ value: c._id, label: c.name }))],
    [categories]
  );

  const filteredItems = useMemo(() => {
    let result = items.filter((i) => {
      if (itemCategoryFilter !== "all" && !i.categoryIds?.includes(itemCategoryFilter)) return false;
      if (itemQuery.trim()) {
        const q = itemQuery.trim().toLowerCase();
        const matches = i.name.toLowerCase().includes(q) || (i.description ?? "").toLowerCase().includes(q);
        if (!matches) return false;
      }
      return true;
    });
    result = [...result].sort((a, b) => {
      if (itemSort === "price-asc") return a.price - b.price;
      if (itemSort === "price-desc") return b.price - a.price;
      return a.name.localeCompare(b.name);
    });
    return result;
  }, [items, itemCategoryFilter, itemQuery, itemSort]);

  useEffect(() => {
    setItemPage(1);
  }, [itemCategoryFilter, itemQuery, itemSort]);

  const totalItemPages = Math.max(1, Math.ceil(filteredItems.length / PAGE_SIZE));
  const pageItems = filteredItems.slice((itemPage - 1) * PAGE_SIZE, itemPage * PAGE_SIZE);

  async function confirmDeleteCategory(category) {
    const confirmed = await confirm({
      title: "Delete Category",
      message: `Remove "${category.name}"? This can't be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!confirmed) return;
    setActionError(null);
    try {
      await categoriesApi.remove(category._id);
      refetch();
      toast.success("Category Deleted", `"${category.name}" was removed.`);
    } catch (err) {
      setActionError(err.message);
      toast.error("Delete Failed", err.message);
    }
  }

  async function confirmDeleteItem(item) {
    const confirmed = await confirm({
      title: "Delete Item",
      message: `Remove "${item.name}"? This can't be undone.`,
      confirmLabel: "Delete",
      tone: "danger",
    });
    if (!confirmed) return;
    setActionError(null);
    try {
      await menuItemsApi.remove(item._id);
      refetch();
      toast.success("Item Deleted", `"${item.name}" was removed.`);
    } catch (err) {
      setActionError(err.message);
      toast.error("Delete Failed", err.message);
    }
  }

  async function toggleAvailability(item) {
    setActionError(null);
    try {
      await menuItemsApi.update(item._id, { isAvailable: !item.isAvailable });
      refetch();
      toast.success(
        !item.isAvailable ? "Marked In Stock" : "Marked Sold Out",
        item.name
      );
    } catch (err) {
      setActionError(err.message);
      toast.error("Update Failed", err.message);
    }
  }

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
            Menu Management
          </Text>
          <Text className="text-sm mt-1" style={{ color: "#7a533e" }}>
            Organize categories and manage every dish and drink you serve.
          </Text>
        </View>
      </View>

      {loading ? <LoadingIndicator /> : null}
      <ErrorBanner message={error ?? actionError} />

      {!loading ? (
        <>
          <View className="flex-row flex-wrap gap-3 mb-6">
            <StatCard
              icon="pricetags-outline"
              label="Total Categories"
              value={stats.totalCategories}
              badge={stats.recentCategories > 0 ? `+${stats.recentCategories} New` : null}
              badgeTone="success"
            />
            <StatCard icon="fast-food-outline" label="Total Menu Items" value={stats.totalItems} tone="danger" />
            <StatCard
              icon="checkmark-circle-outline"
              label="Available Items"
              value={stats.available}
              tone="success"
              badge={`${stats.availablePct}% Live`}
              badgeTone="success"
            />
            <StatCard icon="ban-outline" label="Unavailable Items" value={stats.unavailable} tone="danger" />
          </View>

          {/* Categories Management */}
          <Card className="mb-6 rounded-2xl border-[#f0d9c5]">
            <View className="flex-row items-center justify-between mb-1 flex-wrap gap-3">
              <View className={isMobile ? "w-full" : "flex-1 min-w-[200px]"}>
                <Text className="text-base font-bold" style={{ color: "#2b1409" }}>
                  Categories Management
                </Text>
                <Text className="text-xs mt-0.5" style={{ color: "#8c634d" }}>
                  Organize your menu into groups for better navigation.
                </Text>
              </View>
              <Pressable
                onPress={() => setAddCategoryOpen(true)}
                className="flex-row items-center gap-2 rounded-xl px-4 py-2.5 active:opacity-90"
                style={{ backgroundColor: "#e86f1f" }}
              >
                <Ionicons name="add" size={16} color="#fff" />
                <Text className="text-sm font-bold text-white">Add Category</Text>
              </Pressable>
            </View>

            {categories.length === 0 ? (
              <EmptyState title="No categories yet" subtitle="Add a category to start building your menu." />
            ) : isMobile ? (
              <View className="mt-3">
                {categories.map((c) => (
                  <View key={c._id} className="py-3 border-t border-brand-100 flex-row items-center justify-between gap-3">
                    <View className="flex-row items-center gap-2.5 flex-1">
                      <View className="w-8 h-8 rounded-lg bg-primary-50 items-center justify-center">
                        <Ionicons name="restaurant-outline" size={15} color={colors.primary[600]} />
                      </View>
                      <View className="flex-1">
                        <Text className="text-sm font-semibold text-brand-900" numberOfLines={1}>{c.name}</Text>
                        <View className="flex-row items-center gap-2 mt-1 flex-wrap">
                          <Text className="text-xs text-brand-600">{c.itemCount} Items</Text>
                          <Badge label={c.isActive ? "Active" : "Inactive"} tone={c.isActive ? "success" : "danger"} />
                        </View>
                      </View>
                    </View>
                    <View className="flex-row items-center gap-3">
                      <Pressable onPress={() => setEditingCategory(c)} hitSlop={6}>
                        <Ionicons name="pencil-outline" size={16} color={colors.primary[600]} />
                      </Pressable>
                      <Pressable onPress={() => confirmDeleteCategory(c)} hitSlop={6}>
                        <Ionicons name="trash-outline" size={16} color={colors.danger[600]} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            ) : (
              <View className="mt-4 -mx-4">
                <View className="flex-row px-4 py-3" style={{ backgroundColor: "#fdf4eb" }}>
                  <Text className="flex-1 text-xs font-bold" style={{ color: "#7a533e" }}>CATEGORY NAME</Text>
                  <Text className="w-24 text-xs font-bold" style={{ color: "#7a533e" }}>TOTAL ITEMS</Text>
                  <Text className="w-24 text-xs font-bold" style={{ color: "#7a533e" }}>STATUS</Text>
                  <Text className="w-20 text-xs font-bold text-right" style={{ color: "#7a533e" }}>ACTIONS</Text>
                </View>
                {categories.map((c) => (
                  <View key={c._id} className="flex-row items-center px-4 py-3 border-t border-brand-100">
                    <View className="flex-1 flex-row items-center gap-2">
                      <View className="w-8 h-8 rounded-lg bg-primary-50 items-center justify-center">
                        <Ionicons name="restaurant-outline" size={15} color={colors.primary[600]} />
                      </View>
                      <Text className="text-sm font-semibold text-brand-900">{c.name}</Text>
                    </View>
                    <Text className="w-24 text-sm text-brand-700">{c.itemCount} Items</Text>
                    <View className="w-24">
                      <Badge label={c.isActive ? "Active" : "Inactive"} tone={c.isActive ? "success" : "danger"} />
                    </View>
                    <View className="w-20 flex-row items-center justify-end gap-3">
                      <Pressable onPress={() => setEditingCategory(c)} hitSlop={6}>
                        <Ionicons name="pencil-outline" size={16} color={colors.primary[600]} />
                      </Pressable>
                      <Pressable onPress={() => confirmDeleteCategory(c)} hitSlop={6}>
                        <Ionicons name="trash-outline" size={16} color={colors.danger[600]} />
                      </Pressable>
                    </View>
                  </View>
                ))}
              </View>
            )}
          </Card>

          {/* Menu Items */}
          <Card className="rounded-2xl border-[#f0d9c5]">
            <View className="flex-row items-center justify-between mb-4 flex-wrap gap-3">
              <View className={isMobile ? "w-full" : "flex-1 min-w-[200px]"}>
                <Text className="text-base font-bold" style={{ color: "#2b1409" }}>
                  Menu Items
                </Text>
                <Text className="text-xs mt-0.5" style={{ color: "#8c634d" }}>
                  Detailed overview of all available dishes and drinks.
                </Text>
              </View>
              <Pressable
                onPress={() => setAddItemOpen(true)}
                disabled={categories.length === 0}
                className={`flex-row items-center gap-2 rounded-xl px-4 py-2.5 active:opacity-90 ${
                  categories.length === 0 ? "opacity-50" : ""
                }`}
                style={{ backgroundColor: "#e86f1f" }}
              >
                <Ionicons name="add" size={16} color="#fff" />
                <Text className="text-sm font-bold text-white">Add Item</Text>
              </Pressable>
            </View>

            <View className="flex-row flex-wrap items-center gap-3 mb-4" style={{ zIndex: 20 }}>
              <View
                className={`${
                  isMobile ? "w-full" : "flex-1 min-w-[180px]"
                } flex-row items-center gap-2 border border-brand-300 rounded-lg px-3.5 py-2.5 bg-white`}
              >
                <Ionicons name="search-outline" size={16} color={colors.brand[400]} />
                <TextInput
                  value={itemQuery}
                  onChangeText={setItemQuery}
                  placeholder="Search item name or ingredients..."
                  placeholderTextColor={colors.brand[400]}
                  className="flex-1 text-sm text-brand-900"
                  style={{ outlineStyle: "none" }}
                />
              </View>
              <Dropdown value={itemCategoryFilter} onChange={setItemCategoryFilter} options={categoryOptions} />
              <Dropdown value={itemSort} onChange={setItemSort} options={SORT_OPTIONS} />
            </View>

            {categories.length === 0 ? (
              <EmptyState title="Add a category first" subtitle="Menu items need a category to belong to." />
            ) : pageItems.length === 0 ? (
              <EmptyState title="No items found" subtitle="Try a different search or filter." />
            ) : isMobile ? (
              <View>
                {pageItems.map((item) => (
                  <MobileItemCard
                    key={item._id}
                    item={item}
                    categoryName={(item.categoryIds ?? []).map((id) => categoryById.get(id)).filter(Boolean).join(", ") || "—"}
                    onToggleAvailability={() => toggleAvailability(item)}
                    onEdit={() => setEditingItem(item)}
                    onDelete={() => confirmDeleteItem(item)}
                  />
                ))}
              </View>
            ) : (
              <ScrollView horizontal showsHorizontalScrollIndicator={false} className="-mx-4" contentContainerStyle={{ flexGrow: 1 }}>
                <View className="w-full" style={{ flex: 1, minWidth: 720 }}>
                  <View className="flex-row px-4 py-3" style={{ backgroundColor: "#fdf4eb" }}>
                    <Text className="flex-1 text-xs font-bold" style={{ color: "#7a533e" }}>ITEM</Text>
                    <Text className="w-28 text-xs font-bold" style={{ color: "#7a533e" }}>CATEGORY</Text>
                    <Text className="w-24 text-xs font-bold" style={{ color: "#7a533e" }}>PRICE</Text>
                    <Text className="w-32 text-xs font-bold" style={{ color: "#7a533e" }}>AVAILABILITY</Text>
                    <Text className="w-24 text-xs font-bold" style={{ color: "#7a533e" }}>PREP TIME</Text>
                    <Text className="w-20 text-xs font-bold text-right" style={{ color: "#7a533e" }}>ACTIONS</Text>
                  </View>
                  {pageItems.map((item) => (
                    <ItemRow
                      key={item._id}
                      item={item}
                      categoryName={(item.categoryIds ?? []).map(id => categoryById.get(id)).filter(Boolean).join(', ') || "—"}
                      onToggleAvailability={() => toggleAvailability(item)}
                      onEdit={() => setEditingItem(item)}
                      onDelete={() => confirmDeleteItem(item)}
                    />
                  ))}
                </View>
              </ScrollView>
            )}

            {filteredItems.length > 0 ? (
              <View className="flex-row items-center justify-between flex-wrap gap-3 mt-4">
                <Text className="text-sm text-brand-500">
                  Showing {(itemPage - 1) * PAGE_SIZE + 1}-{Math.min(itemPage * PAGE_SIZE, filteredItems.length)} of{" "}
                  {filteredItems.length} items
                </Text>
                <View className="flex-row flex-wrap items-center gap-1.5">
                  <Pressable
                    disabled={itemPage === 1}
                    onPress={() => setItemPage((p) => p - 1)}
                    className={`p-2 rounded-lg border border-brand-300 ${itemPage === 1 ? "opacity-40" : ""}`}
                  >
                    <Ionicons name="chevron-back" size={16} color={colors.brand[600]} />
                  </Pressable>
                  {Array.from({ length: totalItemPages }, (_, i) => i + 1)
                    .slice(0, 7)
                    .map((p) => (
                      <Pressable
                        key={p}
                        onPress={() => setItemPage(p)}
                        className="w-8 h-8 items-center justify-center rounded-lg"
                        style={
                          p === itemPage
                            ? { backgroundColor: "#3b1c0e" }
                            : { backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e6cbb6" }
                        }
                      >
                        <Text className="text-sm font-semibold" style={{ color: p === itemPage ? "#ffffff" : "#4a2411" }}>
                          {p}
                        </Text>
                      </Pressable>
                    ))}
                  <Pressable
                    disabled={itemPage === totalItemPages}
                    onPress={() => setItemPage((p) => p + 1)}
                    className={`p-2 rounded-lg border border-brand-300 ${itemPage === totalItemPages ? "opacity-40" : ""}`}
                  >
                    <Ionicons name="chevron-forward" size={16} color={colors.brand[600]} />
                  </Pressable>
                </View>
              </View>
            ) : null}
          </Card>
        </>
      ) : null}

      <AddCategoryCard
        visible={addCategoryOpen}
        onClose={() => setAddCategoryOpen(false)}
        onCreated={() => {
          setAddCategoryOpen(false);
          refetch();
          toast.success("Category Added");
        }}
      />
      <EditCategoryCard
        category={editingCategory}
        visible={!!editingCategory}
        onClose={() => setEditingCategory(null)}
        onUpdated={() => {
          setEditingCategory(null);
          refetch();
          toast.success("Category Updated");
        }}
      />
      <AddMenuItemCard
        visible={addItemOpen}
        categories={categories}
        onClose={() => setAddItemOpen(false)}
        onCreated={() => {
          setAddItemOpen(false);
          refetch();
          toast.success("Menu Item Added");
        }}
      />
      <EditMenuItemCard
        item={editingItem}
        categories={categories}
        visible={!!editingItem}
        onClose={() => setEditingItem(null)}
        onUpdated={() => {
          setEditingItem(null);
          refetch();
          toast.success("Menu Item Updated");
        }}
      />
    </Screen>
  );
}

function MobileItemCard({ item, categoryName, onToggleAvailability, onEdit, onDelete }) {
  const tag = item.isBestseller
    ? { label: "Bestseller", tone: "success" }
    : item.isVegetarian
    ? { label: "Vegetarian", tone: "success" }
    : !item.isAvailable
    ? { label: "Out of Stock", tone: "danger" }
    : null;

  return (
    <View className="py-3 border-t border-brand-100 gap-2.5">
      <View className="flex-row items-start justify-between gap-3">
        <View className="flex-row items-center gap-2.5 flex-1">
          <View className="w-10 h-10 rounded-lg bg-brand-100 items-center justify-center">
            <Ionicons name="fast-food-outline" size={18} color={colors.brand[500]} />
          </View>
          <View className="flex-1">
            <Text className="text-sm font-semibold text-brand-900">{item.name}</Text>
            <Text className="text-xs text-brand-500 mt-0.5" numberOfLines={1}>{categoryName}</Text>
            {tag ? (
              <Text className={`text-xs mt-0.5 ${tag.tone === "success" ? "text-success-600" : "text-danger-600"}`}>
                {tag.label}
              </Text>
            ) : null}
          </View>
        </View>
        <View className="items-end">
          <Text className="text-sm font-bold text-primary-700">{formatMoney(item.price)}</Text>
          {(item.parcelCharge ?? 0) > 0 ? (
            <Text className="text-[11px] font-semibold mt-0.5" style={{ color: "#c75410" }}>
              +{formatMoney(item.parcelCharge)} parcel
            </Text>
          ) : null}
        </View>
      </View>

      <View className="flex-row items-center justify-between gap-2">
        <View className="flex-row items-center gap-2">
          <Switch
            value={item.isAvailable}
            onValueChange={onToggleAvailability}
            trackColor={{ false: colors.brand[200], true: colors.primary[300] }}
            thumbColor={item.isAvailable ? colors.primary[600] : colors.white}
          />
          <Text className={`text-xs font-medium ${item.isAvailable ? "text-success-700" : "text-danger-600"}`}>
            {item.isAvailable ? "In Stock" : "Sold Out"}
          </Text>
          {item.prepTimeMinutes ? (
            <View className="flex-row items-center gap-1 ml-2">
              <Ionicons name="time-outline" size={13} color={colors.brand[400]} />
              <Text className="text-xs text-brand-500">{item.prepTimeMinutes}m</Text>
            </View>
          ) : null}
        </View>
        <View className="flex-row items-center gap-3">
          <Pressable onPress={onEdit} hitSlop={6}>
            <Ionicons name="pencil-outline" size={16} color={colors.primary[600]} />
          </Pressable>
          <Pressable onPress={onDelete} hitSlop={6}>
            <Ionicons name="trash-outline" size={16} color={colors.danger[600]} />
          </Pressable>
        </View>
      </View>
    </View>
  );
}

function ItemRow({ item, categoryName, onToggleAvailability, onEdit, onDelete }) {
  const tag = item.isBestseller
    ? { label: "Bestseller", tone: "success" }
    : item.isVegetarian
    ? { label: "Vegetarian", tone: "success" }
    : !item.isAvailable
    ? { label: "Out of Stock", tone: "danger" }
    : null;

  return (
    <View className="flex-row items-center px-4 py-3 border-t border-brand-100">
      <View className="flex-1 flex-row items-center gap-3 pr-2">
        <View className="w-11 h-11 rounded-lg bg-brand-100 items-center justify-center">
          <Ionicons name="fast-food-outline" size={18} color={colors.brand[500]} />
        </View>
        <View className="flex-1">
          <Text className="text-sm font-semibold text-brand-900">{item.name}</Text>
          {tag ? <Text className={`text-xs mt-0.5 ${tag.tone === "success" ? "text-success-600" : "text-danger-600"}`}>{tag.label}</Text> : null}
        </View>
      </View>
      <Text className="w-28 text-sm text-brand-700">{categoryName}</Text>
      <View className="w-24">
        <Text className="text-sm font-bold text-primary-700">{formatMoney(item.price)}</Text>
        {(item.parcelCharge ?? 0) > 0 ? (
          <Text className="text-[11px] font-semibold" style={{ color: "#c75410" }}>
            +{formatMoney(item.parcelCharge)} parcel
          </Text>
        ) : null}
      </View>
      <View className="w-32 flex-row items-center gap-2">
        <Switch
          value={item.isAvailable}
          onValueChange={onToggleAvailability}
          trackColor={{ false: colors.brand[200], true: colors.primary[300] }}
          thumbColor={item.isAvailable ? colors.primary[600] : colors.white}
        />
        <Text className={`text-xs font-medium ${item.isAvailable ? "text-success-700" : "text-danger-600"}`}>
          {item.isAvailable ? "In Stock" : "Sold Out"}
        </Text>
      </View>
      <View className="w-24 flex-row items-center gap-1">
        {item.prepTimeMinutes ? (
          <>
            <Ionicons name="time-outline" size={13} color={colors.brand[400]} />
            <Text className="text-xs text-brand-500">{item.prepTimeMinutes} min</Text>
          </>
        ) : (
          <Text className="text-xs text-brand-400">—</Text>
        )}
      </View>
      <View className="w-20 flex-row items-center justify-end gap-3">
        <Pressable onPress={onEdit} hitSlop={6}>
          <Ionicons name="pencil-outline" size={16} color={colors.primary[600]} />
        </Pressable>
        <Pressable onPress={onDelete} hitSlop={6}>
          <Ionicons name="trash-outline" size={16} color={colors.danger[600]} />
        </Pressable>
      </View>
    </View>
  );
}

const STAT_TONE = {
  brand: { circleBg: "#4a2411", wave: "#8c5332", badgeBg: "bg-brand-100", badgeColor: "#4a2411" },
  success: { circleBg: "#059669", wave: "#10b981", badgeBg: "bg-success-100", badgeColor: colors.success[700] },
  danger: { circleBg: "#e86f1f", wave: "#e86f1f", badgeBg: "bg-danger-100", badgeColor: colors.danger[700] },
};

function StatCard({ icon, label, value, tone = "brand", badge, badgeTone = "brand" }) {
  const t = STAT_TONE[tone] ?? STAT_TONE.brand;
  const b = STAT_TONE[badgeTone] ?? STAT_TONE.brand;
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
      <View className="flex-row items-start justify-between mb-3" style={{ zIndex: 2 }}>
        <View className="w-10 h-10 rounded-full items-center justify-center" style={{ backgroundColor: t.circleBg }}>
          <Ionicons name={icon} size={18} color="#ffffff" />
        </View>
        {badge ? (
          <View className={`px-2.5 py-1 rounded-full ${b.badgeBg}`}>
            <Text className="text-[10px] font-bold" style={{ color: b.badgeColor }}>
              {badge}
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
          className="absolute top-12 left-0 bg-white border border-brand-200 rounded-lg shadow-lg min-w-[160px]"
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
