import { View, Text, Pressable, TextInput, ScrollView } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Card } from "../../components/ui";
import { colors } from "../../theme/colors";

function formatMoney(value) {
  return `₹${(value ?? 0).toFixed(2)}`;
}

// Search box + category chip row shared by both places that pick menu items
// (OrderDetailScreen's new-order builder and AddOrderItemsScreen) — pass its
// query/categoryId back up to filter what's handed to MenuItemPicker below.
export function MenuSearchFilter({ query, onQueryChange, categories, categoryId, onCategoryChange }) {
  return (
    <View className="gap-3">
      <View className="flex-row items-center gap-2 border border-[#f0d9c5] rounded-xl px-3.5 py-2.5 bg-white">
        <Ionicons name="search-outline" size={16} color="#8c634d" />
        <TextInput
          value={query}
          onChangeText={onQueryChange}
          placeholder="Search menu item..."
          placeholderTextColor="#b08d77"
          className="flex-1 text-sm text-[#2b1409]"
          style={{ outlineStyle: "none" }}
        />
      </View>
      <ScrollView horizontal showsHorizontalScrollIndicator={false}>
        <View className="flex-row gap-2">
          <CategoryChip label="All" active={!categoryId} onPress={() => onCategoryChange(null)} />
          {categories?.map((c) => (
            <CategoryChip key={c._id} label={c.name} active={categoryId === c._id} onPress={() => onCategoryChange(c._id)} />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

function CategoryChip({ label, active, onPress }) {
  return (
    <Pressable
      onPress={onPress}
      className={`px-3.5 py-1.5 rounded-full border ${active ? "bg-[#e86f1f] border-[#e86f1f]" : "bg-[#fff9f3] border-[#f0d9c5]"}`}
    >
      <Text className={`text-xs font-bold ${active ? "text-white" : "text-[#7a533e]"}`}>{label}</Text>
    </Pressable>
  );
}

// Given the full catalog and current search/category filter state, returns
// what MenuItemPicker should actually render. Shared so both screens filter
// identically.
export function filterMenu(categories, items, query, categoryId) {
  const filteredCategories = categoryId ? (categories ?? []).filter((c) => c._id === categoryId) : categories ?? [];
  const q = query.trim().toLowerCase();
  const filteredItems = q ? (items ?? []).filter((item) => item.name.toLowerCase().includes(q)) : items ?? [];
  return { filteredCategories, filteredItems };
}

// Shared category-grouped menu picker with quantity steppers — used both to
// build a brand-new order (OrderDetailScreen's "new" mode) and to add items
// to an already-placed order (AddOrderItemsScreen).
export function MenuItemPicker({ categories, items, quantities, onChange, isParcel = false }) {
  if (!categories?.length) return null;

  return (
    <View className="gap-5">
      {categories.map((category) => {
        const categoryItems = (items ?? []).filter((item) => item.categoryIds?.includes(category._id));
        if (categoryItems.length === 0) return null;
        return (
          <View key={category._id}>
            <Text className="text-base font-bold text-[#2b1409] mb-2">{category.name}</Text>
            <View className="gap-2">
              {categoryItems.map((item) => {
                const quantity = quantities[item._id] ?? 0;
                const parcelCharge = isParcel ? (item.parcelCharge ?? 0) : 0;
                return (
                  <Card key={item._id} className="flex-row items-center justify-between rounded-2xl border-[#f0d9c5]">
                    <View className="flex-1 pr-3">
                      <Text className="text-base font-semibold text-[#2b1409]">{item.name}</Text>
                      <View className="flex-row items-center gap-2 flex-wrap mt-0.5">
                        <Text className="text-sm font-semibold text-[#c75410]">{formatMoney(item.price)}</Text>
                        {parcelCharge > 0 ? (
                          <Text className="text-xs font-semibold text-[#7a533e]">
                            +{formatMoney(parcelCharge)} parcel
                          </Text>
                        ) : null}
                      </View>
                    </View>
                    <View className="flex-row items-center gap-3">
                      <Pressable
                        onPress={() => onChange(item._id, -1)}
                        disabled={quantity === 0}
                        hitSlop={8}
                        className={`w-8 h-8 rounded-full items-center justify-center border border-[#f0d9c5] bg-[#fff9f3] ${
                          quantity === 0 ? "opacity-40" : ""
                        }`}
                      >
                        <Ionicons name="remove" size={16} color="#2b1409" />
                      </Pressable>
                      <Text className="text-base font-bold text-[#2b1409] w-5 text-center">{quantity}</Text>
                      <Pressable
                        onPress={() => onChange(item._id, 1)}
                        hitSlop={8}
                        className="w-8 h-8 rounded-full items-center justify-center bg-[#e86f1f] active:bg-[#c75410]"
                      >
                        <Ionicons name="add" size={16} color="#fff" />
                      </Pressable>
                    </View>
                  </Card>
                );
              })}
            </View>
          </View>
        );
      })}
    </View>
  );
}
