import { useEffect, useState } from "react";
import { Modal, Platform, Pressable, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button } from "./Button";

let currentDialog = null;
const dialogListeners = new Set();

function notifyDialog() {
  for (const listener of dialogListeners) {
    listener(currentDialog);
  }
}

export function confirm({
  title,
  message,
  confirmLabel = "Confirm",
  cancelLabel = "Cancel",
  tone = "primary",
}) {
  return new Promise((resolve) => {
    currentDialog = {
      title,
      message,
      confirmLabel,
      cancelLabel,
      tone,
      resolve,
    };
    notifyDialog();
  });
}

export function ConfirmHost() {
  const [dialog, setDialog] = useState(currentDialog);

  useEffect(() => {
    dialogListeners.add(setDialog);
    return () => dialogListeners.delete(setDialog);
  }, []);

  if (!dialog) return null;

  const isDanger = dialog.tone === "danger";

  function handleAnswer(result) {
    const resolver = dialog.resolve;
    currentDialog = null;
    notifyDialog();
    resolver(result);
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={() => handleAnswer(false)}>
      <Pressable
        className="flex-1 items-center justify-center p-4"
        style={{ backgroundColor: "rgba(43, 20, 9, 0.55)" }}
        onPress={() => handleAnswer(false)}
      >
        <Pressable
          onPress={(e) => e.stopPropagation()}
          className="bg-white rounded-2xl w-full max-w-sm overflow-hidden border border-[#f0d9c5]"
          style={Platform.OS === "web" ? { margin: "auto" } : undefined}
        >
          <View className="flex-row items-center justify-between px-5 py-4 border-b border-[#f2e2d4] bg-[#fff9f3]">
            <View className="flex-row items-center gap-2.5 flex-1 pr-2">
              <View
                className="w-8 h-8 rounded-full items-center justify-center"
                style={{ backgroundColor: isDanger ? "#fee2e2" : "#fde9d7" }}
              >
                <Ionicons
                  name={isDanger ? "trash-outline" : "help-circle-outline"}
                  size={17}
                  color={isDanger ? "#b91c1c" : "#e86f1f"}
                />
              </View>
              <Text className="text-base font-extrabold text-[#2b1409] flex-1" numberOfLines={2}>
                {dialog.title}
              </Text>
            </View>
            <Pressable onPress={() => handleAnswer(false)} hitSlop={8}>
              <Ionicons name="close" size={19} color="#8c634d" />
            </Pressable>
          </View>

          {dialog.message ? (
            <View className="px-5 py-4">
              <Text className="text-sm text-[#7a533e] leading-5">{dialog.message}</Text>
            </View>
          ) : null}

          <View className="flex-row gap-2.5 px-5 py-4 border-t border-[#f2e2d4] bg-[#fff9f3]">
            <Button
              label={dialog.cancelLabel}
              variant="outline"
              onPress={() => handleAnswer(false)}
              className="flex-1"
            />
            <Button
              label={dialog.confirmLabel}
              variant={isDanger ? "danger" : "primary"}
              onPress={() => handleAnswer(true)}
              className="flex-1"
            />
          </View>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

