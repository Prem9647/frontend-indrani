import { useEffect, useState } from "react";
import { Modal, View, Text, Pressable, Switch, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button, TextField, ErrorBanner } from "../../components/ui";
import { storage } from "../../lib/storage";
import { colors } from "../../theme/colors";

const GST_STORAGE_KEY = "indhrani_gst_settings";
const PRESET_PERCENTAGES = [5, 12, 18];

export function getDefaultGstSettings() {
  return {
    enabled: false,
    percentage: 0,
  };
}

export async function loadGstSettings() {
  const defaults = getDefaultGstSettings();
  try {
    const raw = await storage.getItem(GST_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw);
    const pct = Number(parsed?.percentage);
    return {
      enabled: Boolean(parsed?.enabled),
      percentage: Number.isFinite(pct) && pct >= 0 && pct <= 100 ? pct : 0,
    };
  } catch {
    return defaults;
  }
}

export async function saveGstSettings(settings) {
  await storage.setItem(GST_STORAGE_KEY, JSON.stringify(settings));
}

export function GstSettingsModal({ visible, settings, onClose, onSave }) {
  const [enabled, setEnabled] = useState(Boolean(settings?.enabled));
  const [percentageText, setPercentageText] = useState(String(settings?.percentage ?? 0));
  const [errorMessage, setErrorMessage] = useState(null);

  useEffect(() => {
    if (!visible) return;
    setEnabled(Boolean(settings?.enabled));
    setPercentageText(settings?.percentage ? String(settings.percentage) : "5");
    setErrorMessage(null);
  }, [visible, settings]);

  if (!visible) return null;

  const parsedPct = Number(percentageText);
  const validPct = Number.isFinite(parsedPct) && parsedPct >= 0 && parsedPct <= 100;
  const halfPct = validPct ? Number((parsedPct / 2).toFixed(2)) : 0;

  async function handleSave() {
    setErrorMessage(null);
    if (enabled) {
      if (!percentageText.trim() || !Number.isFinite(parsedPct) || parsedPct <= 0 || parsedPct > 100) {
        setErrorMessage("Enter a valid GST percentage between 0.1 and 100.");
        return;
      }
      await onSave({ enabled: true, percentage: Number(parsedPct.toFixed(2)) });
    } else {
      const savedPct = Number.isFinite(parsedPct) && parsedPct > 0 && parsedPct <= 100 ? Number(parsedPct.toFixed(2)) : 0;
      await onSave({ enabled: false, percentage: savedPct });
    }
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center p-4" style={{ backgroundColor: "rgba(43, 20, 9, 0.55)" }}>
        <View
          className="bg-white rounded-2xl w-full max-w-md overflow-hidden border border-[#f0d9c5]"
          style={Platform.OS === "web" ? { margin: "auto" } : {}}
        >
          <View className="flex-row items-center justify-between px-5 py-4 border-b border-[#f2e2d4] bg-[#fff9f3]">
            <View className="flex-row items-center gap-2.5">
              <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
                <Ionicons name="calculator-outline" size={16} color="#e86f1f" />
              </View>
              <Text className="text-lg font-extrabold text-[#2b1409]">GST Setup</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={20} color="#8c634d" />
            </Pressable>
          </View>

          <View className="p-5 gap-4">
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-3">
                <Text className="text-sm font-bold text-[#2b1409]">Apply GST on Bills</Text>
                <Text className="text-xs text-[#8c634d] mt-0.5">
                  When off, bills print direct item amounts without GST.
                </Text>
              </View>
              <Switch
                value={enabled}
                onValueChange={(v) => {
                  setEnabled(v);
                  setErrorMessage(null);
                  if (v && (!percentageText || Number(percentageText) <= 0)) {
                    setPercentageText("5");
                  }
                }}
                trackColor={{ true: "#f5a96b", false: "#e6d2c0" }}
                thumbColor={enabled ? "#e86f1f" : "#ffffff"}
              />
            </View>

            {enabled ? (
              <View className="gap-3 pt-2 border-t border-[#f2e2d4]">
                <TextField
                  label="GST Percentage (%)"
                  value={percentageText}
                  onChangeText={(v) => {
                    setPercentageText(v);
                    setErrorMessage(null);
                  }}
                  placeholder="e.g. 5"
                  keyboardType="decimal-pad"
                />

                <View className="flex-row items-center gap-2 flex-wrap">
                  <Text className="text-xs font-bold text-[#7a533e]">Quick Select:</Text>
                  {PRESET_PERCENTAGES.map((pct) => {
                    const active = Number(percentageText) === pct;
                    return (
                      <Pressable
                        key={pct}
                        onPress={() => {
                          setPercentageText(String(pct));
                          setErrorMessage(null);
                        }}
                        className={`px-3 py-1.5 rounded-xl border ${
                          active ? "bg-[#e86f1f] border-[#e86f1f]" : "bg-[#fff9f3] border-[#f0d9c5]"
                        }`}
                      >
                        <Text className={`text-xs font-bold ${active ? "text-white" : "text-[#7a533e]"}`}>
                          {pct}%
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>

                {validPct && parsedPct > 0 ? (
                  <View className="p-3 rounded-xl bg-[#fdf4eb] border border-[#f0d9c5]">
                    <Text className="text-xs text-[#7a533e]">
                      Split on bill: <Text className="font-bold text-[#2b1409]">CGST ({halfPct}%)</Text> +{" "}
                      <Text className="font-bold text-[#2b1409]">SGST ({halfPct}%)</Text> included in item total.
                    </Text>
                  </View>
                ) : null}
              </View>
            ) : null}

            <ErrorBanner message={errorMessage} />
          </View>

          <View className="flex-row gap-2 px-5 py-4 border-t border-[#f2e2d4] bg-[#fff9f3]">
            <Button label="Cancel" variant="outline" onPress={onClose} className="flex-1" />
            <Button label="Save" onPress={handleSave} className="flex-1" />
          </View>
        </View>
      </View>
    </Modal>
  );
}

