import { useEffect, useState } from "react";
import { Modal, View, Text, Pressable, ScrollView } from "react-native";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ionicons } from "@expo/vector-icons";
import { Card, Badge, Button, TextField, ErrorBanner } from "../../components/ui";
import { categoriesApi } from "../../api/categories.api";
import { colors } from "../../theme/colors";

const editCategorySchema = z.object({
  name: z.string().min(1, "Category name is required"),
});

// Delete lives as a direct row action in MenuScreen.js (matching the
// mockup's edit/delete icon pair per row), not duplicated in here too.
export function EditCategoryCard({ category, visible, onClose, onUpdated }) {
  const [formError, setFormError] = useState(null);
  const [isActive, setIsActive] = useState(category?.isActive ?? true);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [statusError, setStatusError] = useState(null);

  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(editCategorySchema), defaultValues: { name: "" } });

  useEffect(() => {
    if (visible && category) {
      setFormError(null);
      setStatusError(null);
      setIsActive(category.isActive);
      reset({ name: category.name });
    }
  }, [visible, category, reset]);

  if (!category) return null;

  async function onSubmit(values) {
    setFormError(null);
    try {
      const { data } = await categoriesApi.update(category._id, values);
      onUpdated(data);
    } catch (err) {
      setFormError(err.message);
    }
  }

  async function toggleActive() {
    setStatusError(null);
    setStatusSubmitting(true);
    try {
      const { data } = await categoriesApi.update(category._id, { isActive: !isActive });
      setIsActive(data.isActive);
      onUpdated(data);
    } catch (err) {
      setStatusError(err.message);
    } finally {
      setStatusSubmitting(false);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable className="flex-1 items-center justify-center p-4" style={{ backgroundColor: "rgba(43, 20, 9, 0.55)" }} onPress={onClose}>
        <Pressable onPress={(e) => e.stopPropagation()} className="w-full max-w-[420px]">
          <ScrollView keyboardShouldPersistTaps="handled">
            <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5] mb-4">
              <View className="flex-row items-center justify-between px-5 py-4 border-b border-[#f2e2d4] bg-[#fff9f3]">
                <View className="flex-row items-center gap-2.5">
                  <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
                    <Ionicons name="create-outline" size={16} color="#e86f1f" />
                  </View>
                  <Text className="text-lg font-extrabold text-[#2b1409]">Edit Category</Text>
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
                    <TextField
                      label="Category Name"
                      value={value}
                      onChangeText={onChange}
                      onBlur={onBlur}
                      error={errors.name?.message}
                    />
                  )}
                />
                <Button label="Update Category" onPress={handleSubmit(onSubmit)} loading={isSubmitting} />
              </View>
            </Card>

            <Card className="gap-3 rounded-2xl border-[#f0d9c5]">
              <View className="flex-row items-center justify-between">
                <Text className="text-base font-bold text-[#2b1409]">Status</Text>
                <Badge label={isActive ? "Active" : "Inactive"} tone={isActive ? "success" : "danger"} />
              </View>
              <ErrorBanner message={statusError} />
              <Button
                label={isActive ? "Deactivate" : "Activate"}
                variant={isActive ? "danger" : "primary"}
                onPress={toggleActive}
                loading={statusSubmitting}
              />
            </Card>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}
