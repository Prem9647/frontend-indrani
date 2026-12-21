import React, { useState, useEffect } from "react";
import { Modal, View, Text, TextInput, Pressable, Platform } from "react-native";

export function CancelPromptModal({ visible, title, message, onCancel, onConfirm }) {
  const [value, setValue] = useState("1");

  useEffect(() => {
    if (visible) setValue("1");
  }, [visible]);

  if (!visible) return null;

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onCancel}>
      <View className="flex-1 items-center justify-center p-4" style={{ backgroundColor: "rgba(43, 20, 9, 0.55)" }}>
        <View
          className="bg-white rounded-2xl w-full max-w-sm overflow-hidden border border-[#f0d9c5]"
          style={Platform.OS === "web" ? { margin: "auto" } : {}}
        >
          <View className="p-5 border-b border-[#f2e2d4] bg-[#fff9f3]">
            <Text className="text-lg font-extrabold text-[#2b1409] mb-1.5">{title}</Text>
            <Text className="text-sm text-[#7a533e]">{message}</Text>
          </View>
          <View className="p-5">
            <TextInput
              className="border border-[#f0d9c5] rounded-xl p-3 text-base text-[#2b1409] bg-[#fdf4eb]"
              style={Platform.OS === "web" ? { outlineStyle: "none" } : undefined}
              value={value}
              onChangeText={setValue}
              keyboardType="number-pad"
              autoFocus
            />
          </View>
          <View className="flex-row border-t border-[#f2e2d4]">
            <Pressable
              className="flex-1 p-4 items-center justify-center border-r border-[#f2e2d4]"
              onPress={onCancel}
              style={({ pressed }) => ({ backgroundColor: pressed ? "#fdf4eb" : "#ffffff" })}
            >
              <Text className="text-base font-semibold text-[#7a533e]">Cancel</Text>
            </Pressable>
            <Pressable
              className="flex-1 p-4 items-center justify-center"
              onPress={() => onConfirm(value)}
              style={({ pressed }) => ({ backgroundColor: pressed ? "#fde9d7" : "#fff9f3" })}
            >
              <Text className="text-base font-bold text-[#c75410]">OK</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}
