import { useEffect, useState } from "react";
import { AppState, Linking, Modal, Platform, Text, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { api } from "../../api/client";
import { Button } from "./Button";
import appConfig from "../../../app.json";

const CURRENT_VERSION = appConfig?.expo?.version || "1.0.0";

export function compareVersions(a, b) {
  const pa = String(a || "0")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const pb = String(b || "0")
    .split(".")
    .map((n) => parseInt(n, 10) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] || 0;
    const db = pb[i] || 0;
    if (da > db) return 1;
    if (da < db) return -1;
  }
  return 0;
}

function shouldCheckAppUpdates() {
  if (Platform.OS !== "web") return true;
  return typeof window !== "undefined" && Boolean(window.electronPrinter?.isElectron);
}

/**
 * Checks `/api/app-version` on launch and foreground resume, showing an update
 * modal when a newer app release is configured on the server.
 */
export function AppUpdatePrompt() {
  const [updateInfo, setUpdateInfo] = useState(null);
  const [dismissedVersion, setDismissedVersion] = useState(null);

  useEffect(() => {
    if (!shouldCheckAppUpdates()) return;
    let cancelled = false;

    const checkForUpdate = async () => {
      try {
        const res = await api.get("/app-version", { timeout: 6000 });
        if (cancelled) return;
        const data = res?.data;
        if (!data?.latestVersion) return;

        if (compareVersions(data.latestVersion, CURRENT_VERSION) > 0) {
          const required = Boolean(
            data.minVersion && compareVersions(data.minVersion, CURRENT_VERSION) > 0
          );
          setUpdateInfo({
            latestVersion: data.latestVersion,
            updateUrl: data.updateUrl || "",
            required,
          });
        } else {
          setUpdateInfo(null);
        }
      } catch {
        // Silent fail when offline or server unreachable so startup is never blocked
      }
    };

    checkForUpdate();

    const sub = AppState.addEventListener("change", (nextState) => {
      if (nextState === "active") {
        checkForUpdate();
      }
    });

    return () => {
      cancelled = true;
      sub.remove();
    };
  }, []);

  if (!updateInfo) return null;
  if (!updateInfo.required && dismissedVersion === updateInfo.latestVersion) return null;

  const handleUpdatePress = async () => {
    if (updateInfo.updateUrl) {
      try {
        await Linking.openURL(updateInfo.updateUrl);
      } catch {
        // Ignore invalid URL errors
      }
    }
    if (!updateInfo.required) {
      setDismissedVersion(updateInfo.latestVersion);
    }
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={() => {
        if (!updateInfo.required) {
          setDismissedVersion(updateInfo.latestVersion);
        }
      }}
    >
      <View
        className="flex-1 items-center justify-center px-5"
        style={{ backgroundColor: "rgba(43, 20, 9, 0.55)" }}
      >
        <View
          className="w-full max-w-[380px] rounded-2xl bg-[#fff9f3] p-6"
          style={{
            borderWidth: 1,
            borderColor: "#f0d9c5",
            ...(Platform.OS === "web"
              ? { boxShadow: "0px 14px 28px rgba(43, 20, 9, 0.22)" }
              : {
                  shadowColor: "#2b1409",
                  shadowOffset: { width: 0, height: 10 },
                  shadowOpacity: 0.22,
                  shadowRadius: 18,
                  elevation: 8,
                }),
          }}
        >
          <View className="flex-row items-center gap-3 mb-3">
            <View className="w-10 h-10 rounded-full items-center justify-center bg-[#fde9d7]">
              <Ionicons name="cloud-download-outline" size={22} color="#e86f1f" />
            </View>
            <View className="flex-1">
              <Text className="text-lg font-extrabold text-[#2b1409]">
                {updateInfo.required ? "Update Required" : "Update Available"}
              </Text>
              <Text className="text-xs font-semibold text-[#c75410]">
                New version v{updateInfo.latestVersion}
              </Text>
            </View>
          </View>

          <Text className="text-sm text-[#5c3a28] leading-5 mb-5">
            A newer version of Indrani Mess (v{updateInfo.latestVersion}) is available. You are currently on v{CURRENT_VERSION}.
            {updateInfo.updateUrl
              ? " Tap Update Now to download and install the latest build."
              : " Please download and install the latest update."}
          </Text>

          <View className="flex-row justify-end gap-2.5">
            {!updateInfo.required && (
              <Button
                label="Later"
                variant="secondary"
                onPress={() => setDismissedVersion(updateInfo.latestVersion)}
              />
            )}
            <Button
              label={updateInfo.updateUrl ? "Update Now" : "OK"}
              onPress={handleUpdatePress}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}

