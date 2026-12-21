import { useEffect, useState } from "react";
import { Modal, View, Text, Pressable, ScrollView, Switch } from "react-native";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ionicons } from "@expo/vector-icons";
import { Card, Button, TextField, ErrorBanner } from "../../components/ui";
import { menuItemsApi } from "../../api/menuItems.api";
import { colors } from "../../theme/colors";

const addMenuItemSchema = z.object({
  name: z.string().min(1, "Item name is required"),
  description: z.string().optional(),
  price: z.coerce.number({ invalid_type_error: "Enter a price" }).nonnegative(),
  parcelCharge: z.coerce.number({ invalid_type_error: "Enter a parcel charge" }).nonnegative().optional(),
  prepTimeMinutes: z.coerce.number().nonnegative().optional(),
  categoryIds: z.array(z.string()).min(1, "Choose at least one category"),
});

const DEFAULTS = { name: "", description: "", price: "", parcelCharge: "", prepTimeMinutes: "", categoryIds: [] };

export function AddMenuItemCard({ visible, categories, onClose, onCreated }) {
  const [formError, setFormError] = useState(null);
  const [isBestseller, setIsBestseller] = useState(false);
  const [isVegetarian, setIsVegetarian] = useState(false);

  const {
    control,
    handleSubmit,
    watch,
    setValue,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({
    resolver: zodResolver(addMenuItemSchema),
    defaultValues: { ...DEFAULTS, categoryIds: categories.length ? [categories[0]._id] : [] },
  });
  const categoryIds = watch("categoryIds");

  useEffect(() => {
    if (visible) {
      setFormError(null);
      setIsBestseller(false);
      setIsVegetarian(false);
      reset({ ...DEFAULTS, categoryIds: categories.length ? [categories[0]._id] : [] });
    }
  }, [visible, categories, reset]);

  async function onSubmit(values) {
    setFormError(null);
    try {
      await menuItemsApi.create({
        ...values,
        parcelCharge: values.parcelCharge ? Number(values.parcelCharge) : 0,
        prepTimeMinutes: values.prepTimeMinutes || undefined,
        isBestseller,
        isVegetarian,
      });
      onCreated();
    } catch (err) {
      setFormError(err.message);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable className="flex-1 items-center justify-center p-4" style={{ backgroundColor: "rgba(43, 20, 9, 0.55)" }} onPress={onClose}>
        <Pressable onPress={(e) => e.stopPropagation()} className="w-full max-w-[460px]" style={{ maxHeight: "90%" }}>
          <ScrollView keyboardShouldPersistTaps="handled">
            <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5]">
              <View className="flex-row items-center justify-between px-5 py-4 border-b border-[#f2e2d4] bg-[#fff9f3]">
                <View className="flex-row items-center gap-2.5">
                  <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
                    <Ionicons name="fast-food-outline" size={16} color="#e86f1f" />
                  </View>
                  <Text className="text-lg font-extrabold text-[#2b1409]">Add Menu Item</Text>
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

              <ToggleRow label="Bestseller" value={isBestseller} onChange={setIsBestseller} />
              <ToggleRow label="Vegetarian" value={isVegetarian} onChange={setIsVegetarian} />

              <View className="flex-row gap-3 mt-2">
                <Button label="Cancel" variant="outline" className="flex-1" onPress={onClose} />
                <Button label="Save" className="flex-1" onPress={handleSubmit(onSubmit)} loading={isSubmitting} />
              </View>
              </View>
            </Card>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

export function ToggleRow({ label, value, onChange }) {
  return (
    <View className="flex-row items-center justify-between py-1">
      <Text className="text-sm font-semibold text-[#2b1409]">{label}</Text>
      <Switch
        value={value}
        onValueChange={onChange}
        trackColor={{ false: "#e6d2c0", true: "#f5a96b" }}
        thumbColor={value ? "#e86f1f" : "#ffffff"}
      />
    </View>
  );
}
