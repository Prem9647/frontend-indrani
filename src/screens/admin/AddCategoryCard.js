import { useEffect, useState } from "react";
import { Modal, View, Text, Pressable, ScrollView } from "react-native";
import { Controller, useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { z } from "zod";
import { Ionicons } from "@expo/vector-icons";
import { Card, Button, TextField, ErrorBanner } from "../../components/ui";
import { categoriesApi } from "../../api/categories.api";
import { colors } from "../../theme/colors";

const addCategorySchema = z.object({
  name: z.string().min(1, "Category name is required"),
});

export function AddCategoryCard({ visible, onClose, onCreated }) {
  const [formError, setFormError] = useState(null);
  const {
    control,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm({ resolver: zodResolver(addCategorySchema), defaultValues: { name: "" } });

  useEffect(() => {
    if (visible) {
      setFormError(null);
      reset({ name: "" });
    }
  }, [visible, reset]);

  async function onSubmit(values) {
    setFormError(null);
    try {
      await categoriesApi.create(values);
      onCreated();
    } catch (err) {
      setFormError(err.message);
    }
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <Pressable className="flex-1 items-center justify-center p-4" style={{ backgroundColor: "rgba(43, 20, 9, 0.55)" }} onPress={onClose}>
        <Pressable onPress={(e) => e.stopPropagation()} className="w-full max-w-[420px]">
          <ScrollView keyboardShouldPersistTaps="handled">
            <Card className="!p-0 rounded-2xl overflow-hidden border-[#f0d9c5]">
              <View className="flex-row items-center justify-between px-5 py-4 border-b border-[#f2e2d4] bg-[#fff9f3]">
                <View className="flex-row items-center gap-2.5">
                  <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
                    <Ionicons name="albums-outline" size={16} color="#e86f1f" />
                  </View>
                  <Text className="text-lg font-extrabold text-[#2b1409]">Add Category</Text>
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
