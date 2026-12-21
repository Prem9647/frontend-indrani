import { useEffect, useState } from "react";
import { Modal, View, Text, Pressable, ScrollView } from "react-native";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ionicons } from "@expo/vector-icons";
import { Card, Button, TextField, ErrorBanner } from "../../components/ui";
import { menuItemsApi } from "../../api/menuItems.api";
import { colors } from "../../theme/colors";
import { ToggleRow } from "./AddMenuItemCard";

const editMenuItemSchema = z.object({
  name: z.string().min(1, "Item name is required"),
  description: z.string().optional(),
  price: z.coerce.number({ invalid_type_error: "Enter a price" }).nonnegative(),
  parcelCharge: z.coerce.number({ invalid_type_error: "Enter a parcel charge" }).nonnegative().optional(),
  prepTimeMinutes: z.coerce.number().nonnegative().optional(),
  categoryIds: z.array(z.string()).min(1, "Choose at least one category"),
});

// Delete lives as a direct row action in MenuScreen.js (matching the
// mockup's edit/delete icon pair per row), not duplicated in here too.
export function EditMenuItemCard({ item, categories, visible, onClose, onUpdated }) {
  const [formError, setFormError] = useState(null);
  const [isAvailable, setIsAvailable] = useState(item?.isAvailable ?? true);
  const [isBestseller, setIsBestseller] = useState(item?.isBestseller ?? false);
  const [isVegetarian, setIsVegetarian] = useState(item?.isVegetarian ?? false);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(editMenuItemSchema),
    defaultValues: { name: "", description: "", price: "", parcelCharge: "", prepTimeMinutes: "", categoryIds: [] },
  });
  const categoryIds = watch("categoryIds");

  useEffect(() => {
    if (visible && item) {
      setFormError(null);
      setIsAvailable(item.isAvailable);
      setIsBestseller(item.isBestseller ?? false);
      setIsVegetarian(item.isVegetarian ?? false);
      reset({
        name: item.name,
        description: item.description ?? "",
        price: String(item.price),
        parcelCharge: item.parcelCharge ? String(item.parcelCharge) : "",
        prepTimeMinutes: item.prepTimeMinutes ? String(item.prepTimeMinutes) : "",
        categoryId: undefined,
        categoryIds: item.categoryIds ?? (item.categoryId ? [item.categoryId] : []),
      });
    }
  }, [visible, item, reset]);

  if (!item) return null;

  async function onSubmit(values) {
    setFormError(null);
    try {
      const { data } = await menuItemsApi.update(item._id, {
        ...values,
        parcelCharge: values.parcelCharge ? Number(values.parcelCharge) : 0,
        prepTimeMinutes: values.prepTimeMinutes || undefined,
        isAvailable,
        isBestseller,
        isVegetarian,
      });
      onUpdated(data);
    } catch (err) {
      setFormError(err.message);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable className="flex-1 items-center justify-center p-4" style={{ backgroundColor: "rgba(43, 20, 9, 0.55)" }} onPress={onClose}>
        <Pressable onPress={(e) => e.stopPropagation()} className="w-full max-w-[460px]" style={{ maxHeight: "90%" }}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5] mb-4">
              <View className="flex-row items-center justify-between px-5 py-4 border-b border-[#f2e2d4] bg-[#fff9f3]">
                <View className="flex-row items-center gap-2.5">
                  <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
                    <Ionicons name="create-outline" size={16} color="#e86f1f" />
                  </View>
                  <Text className="text-lg font-extrabold text-[#2b1409]">Edit Menu Item</Text>
                </View>
                <Pressable onPress={onClose} hitSlop={8}>
                  <Ionicons name="close" size={20} color="#8c634d" />
                </Pressable>
              </View>
              <View className="p-5 gap-3">
                <ErrorBanner message={formError} />

              <Controller
                control={control}
                name="name"
                render={({ field: { value, onChange, onBlur } }) => (
                  <TextField label="Item Name" value={value} onChangeText={onChange} onBlur={onBlur} error={errors.name?.message} />
                )}
              />
              <Controller
                control={control}
                name="description"
                render={({ field: { value, onChange, onBlur } }) => (
                  <TextField label="Description (optional)" value={value} onChangeText={onChange} onBlur={onBlur} />
                )}
              />
              <View className="flex-row gap-3">
                <Controller
                  control={control}
                  name="price"
                  render={({ field: { value, onChange, onBlur } }) => (
                    <TextField
                      label="Price"
                      value={String(value)}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      error={errors.price?.message}
                      keyboardType="decimal-pad"
                      className="flex-1"
                    />
                  )}
                />
                <Controller
                  control={control}
                  name="parcelCharge"
                  render={({ field: { value, onChange, onBlur } }) => (
                    <TextField
                      label="Parcel Charge (₹)"
                      placeholder="0"
                      value={String(value)}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      error={errors.parcelCharge?.message}
                      keyboardType="decimal-pad"
                      className="flex-1"
                    />
                  )}
                />
              </View>
              <Controller
                control={control}
                name="prepTimeMinutes"
                render={({ field: { value, onChange, onBlur } }) => (
                  <TextField
                    label="Prep Time (min)"
                    value={String(value)}
                    onChangeText={onChange}
                    onBlur={onBlur}
                    keyboardType="number-pad"
                  />
                )}
              />

              <View>
                <Text className="text-xs font-bold uppercase tracking-wider text-[#7a533e] mb-1.5">Categories</Text>
                <View className="flex-row flex-wrap gap-2">
                  {categories.map((category) => {
                    const isSelected = categoryIds.includes(category._id);
                    return (
                      <Pressable
                        key={category._id}
                        onPress={() => {
                          if (isSelected) {
                            setValue("categoryIds", categoryIds.filter(id => id !== category._id));
                          } else {
                            setValue("categoryIds", [...categoryIds, category._id]);
                          }
                        }}
                        className={`px-3.5 py-2 rounded-xl border ${
                          isSelected ? "bg-[#e86f1f] border-[#e86f1f]" : "bg-[#fff9f3] border-[#f0d9c5]"
                        }`}
                      >
                        <Text className={`text-sm font-semibold ${isSelected ? "text-white" : "text-[#7a533e]"}`}>
                          {category.name}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                {errors.categoryIds ? <Text className="text-xs font-medium text-[#c43a3a] mt-1">{errors.categoryIds.message}</Text> : null}
              </View>

              <ToggleRow label="Available (In Stock)" value={isAvailable} onChange={setIsAvailable} />
              <ToggleRow label="Bestseller" value={isBestseller} onChange={setIsBestseller} />
              <ToggleRow label="Vegetarian" value={isVegetarian} onChange={setIsVegetarian} />

              <Button label="Save Changes" onPress={handleSubmit(onSubmit)} loading={isSubmitting} />
              </View>
            </Card>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
