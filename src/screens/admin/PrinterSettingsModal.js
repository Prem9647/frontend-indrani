import { useEffect, useState } from "react";
import { Modal, View, Text, Pressable, ScrollView, Switch, Platform } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { Button, ErrorBanner } from "../../components/ui";
import { colors } from "../../theme/colors";
import {
  buildSampleReceipt,
  connectSerialPort,
  hasAuthorizedSerialPort,
  isElectronApp,
  isWebSerialSupported,
  listSystemPrinters,
  printReceipt,
  scanElectronSerialPorts,
} from "../../lib/thermalPrinter";

const MODE_OPTIONS_DESKTOP = [
  ...(isElectronApp() ? [{ value: "electron", label: "Windows Printer (USB / BT)", hint: "Silent print via installed Windows driver" }] : []),
  ...(isWebSerialSupported()
    ? [{ value: "serial", label: "USB / BT Direct (ESC/POS)", hint: "Direct raw ESC/POS + Auto-Cut (Bluetooth COM / USB)" }]
    : []),
];

const MODE_OPTIONS_ANDROID = [
  { value: "android_rawbt", label: "Bluetooth / USB-OTG (RawBT)", hint: "Raw ESC/POS + auto-cut via RawBT Print Service" },
];

export function PrinterSettingsModal({ visible, settings, onClose, onSave }) {
  const [draft, setDraft] = useState(settings);
  const [systemPrinters, setSystemPrinters] = useState([]);
  const [serialPorts, setSerialPorts] = useState([]);
  const [scanningPorts, setScanningPorts] = useState(false);
  const [serialReady, setSerialReady] = useState(false);
  const [statusMessage, setStatusMessage] = useState(null);
  const [errorMessage, setErrorMessage] = useState(null);
  const [testing, setTesting] = useState(false);

  const modeOptions = Platform.OS === "android" ? MODE_OPTIONS_ANDROID : MODE_OPTIONS_DESKTOP;

  async function refreshSerialPorts() {
    if (!isElectronApp() || !isWebSerialSupported()) return;
    setScanningPorts(true);
    try {
      const ports = await scanElectronSerialPorts();
      setSerialPorts(ports);
    } finally {
      setScanningPorts(false);
    }
  }

  useEffect(() => {
    if (!visible) return;
    const validModes = modeOptions.map((o) => o.value);
    const nextMode = validModes.includes(settings.mode) ? settings.mode : (validModes[0] ?? settings.mode);
    setDraft({ ...settings, mode: nextMode });
    setStatusMessage(null);
    setErrorMessage(null);

    if (isElectronApp()) {
      listSystemPrinters().then(setSystemPrinters);
      refreshSerialPorts();
    }
    if (isWebSerialSupported()) {
      hasAuthorizedSerialPort().then(setSerialReady);
    }
  }, [visible, settings, modeOptions]);

  if (!visible) return null;

  async function handleConnectSerial(portName = "") {
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      await connectSerialPort(draft.baudRate, portName);
      if (portName) {
        setDraft((prev) => ({ ...prev, serialPortName: portName }));
      }
      setSerialReady(true);
      setStatusMessage(
        portName ? `Connected to ${portName} (ESC/POS ready).` : "USB / Bluetooth serial port connected."
      );
    } catch (err) {
      setErrorMessage(err.message);
    }
  }

  async function handleTestPrint() {
    setErrorMessage(null);
    setStatusMessage(null);
    setTesting(true);
    try {
      await printReceipt(buildSampleReceipt(), draft);
      setStatusMessage("Test receipt sent to printer.");
    } catch (err) {
      setErrorMessage(err.message);
    } finally {
      setTesting(false);
    }
  }

  async function handleSave() {
    setErrorMessage(null);
    await onSave(draft);
    onClose();
  }

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View className="flex-1 items-center justify-center p-4" style={{ backgroundColor: "rgba(43, 20, 9, 0.55)" }}>
        <View
          className="bg-white rounded-2xl w-full max-w-md max-h-[90%] overflow-hidden border border-[#f0d9c5]"
          style={Platform.OS === "web" ? { margin: "auto" } : {}}
        >
          <View className="flex-row items-center justify-between px-5 py-4 border-b border-[#f2e2d4] bg-[#fff9f3]">
            <View className="flex-row items-center gap-2.5">
              <View className="w-8 h-8 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
                <Ionicons name="print-outline" size={16} color="#e86f1f" />
              </View>
              <Text className="text-lg font-extrabold text-[#2b1409]">KP307 Thermal Printer</Text>
            </View>
            <Pressable onPress={onClose} hitSlop={8}>
              <Ionicons name="close" size={20} color="#8c634d" />
            </Pressable>
          </View>

          <ScrollView className="p-5" contentContainerStyle={{ gap: 16 }}>
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-3">
                <Text className="text-sm font-bold text-[#2b1409]">Auto-print on Generate Bill</Text>
                <Text className="text-xs text-[#8c634d] mt-0.5">
                  Automatically print receipt when closing an order
                </Text>
              </View>
              <Switch
                value={draft.autoPrint !== false}
                onValueChange={(v) => setDraft((prev) => ({ ...prev, autoPrint: v }))}
                trackColor={{ true: "#f5a96b", false: "#e6d2c0" }}
                thumbColor={draft.autoPrint !== false ? "#e86f1f" : "#ffffff"}
              />
            </View>

            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-3">
                <Text className="text-sm font-bold text-[#2b1409]">Auto-Cut Paper (ESC/POS)</Text>
                <Text className="text-xs text-[#8c634d] mt-0.5">
                  Triggers KP307 cutter after printing
                </Text>
              </View>
              <Switch
                value={draft.autoCut !== false}
                onValueChange={(v) => setDraft((prev) => ({ ...prev, autoCut: v }))}
                trackColor={{ true: "#f5a96b", false: "#e6d2c0" }}
                thumbColor={draft.autoCut !== false ? "#e86f1f" : "#ffffff"}
              />
            </View>

            <View className="gap-2">
              <Text className="text-xs font-bold text-[#7a533e] uppercase tracking-wider">Connection Method</Text>
              {modeOptions.length === 0 ? (
                <Text className="text-xs text-[#8c634d]">
                  USB / BT Direct printing requires Chrome/Edge on desktop or the Indrani Mess Desktop App.
                </Text>
              ) : (
                modeOptions.map((opt) => {
                  const active = draft.mode === opt.value;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => setDraft((prev) => ({ ...prev, mode: opt.value }))}
                      className={`p-3 rounded-xl border ${
                        active ? "border-[#e86f1f] bg-[#fff4e8]" : "border-[#f0d9c5] bg-white"
                      }`}
                    >
                      <View className="flex-row items-center justify-between">
                        <Text className={`text-sm font-bold ${active ? "text-[#c75410]" : "text-[#2b1409]"}`}>
                          {opt.label}
                        </Text>
                        <Ionicons
                          name={active ? "radio-button-on" : "radio-button-off"}
                          size={18}
                          color={active ? "#e86f1f" : "#b08d77"}
                        />
                      </View>
                      <Text className="text-xs text-[#8c634d] mt-0.5">{opt.hint}</Text>
                    </Pressable>
                  );
                })
              )}
            </View>

            {draft.mode === "electron" ? (
              <View className="gap-2">
                <Text className="text-xs font-bold text-[#7a533e] uppercase tracking-wider">Windows Printer</Text>
                {systemPrinters.length === 0 ? (
                  <Text className="text-xs text-[#8c634d]">
                    No printers detected yet. Windows default printer will be used.
                  </Text>
                ) : (
                  <View className="gap-1.5">
                    {systemPrinters.map((p) => {
                      const selected = draft.deviceName === p.name || (!draft.deviceName && p.isDefault);
                      return (
                        <Pressable
                          key={p.name}
                          onPress={() => setDraft((prev) => ({ ...prev, deviceName: p.name }))}
                          className={`px-3 py-2 rounded-xl border flex-row items-center justify-between ${
                            selected ? "border-[#e86f1f] bg-[#fff4e8]" : "border-[#f0d9c5] bg-white"
                          }`}
                        >
                          <Text className="text-sm font-medium text-[#2b1409] flex-1 pr-2" numberOfLines={1}>
                            {p.displayName || p.name}
                          </Text>
                          {p.isDefault ? <Text className="text-[10px] font-bold text-[#c75410]">DEFAULT</Text> : null}
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
            ) : null}

            {draft.mode === "serial" ? (
              isElectronApp() ? (
                <View className="gap-2">
                  <View className="flex-row items-center justify-between">
                    <Text className="text-xs font-bold text-[#7a533e] uppercase tracking-wider">
                      Bluetooth / USB COM Port
                    </Text>
                    <Pressable
                      onPress={refreshSerialPorts}
                      disabled={scanningPorts}
                      className="px-2.5 py-1 rounded-lg bg-[#fff4e8] border border-[#f0d9c5]"
                    >
                      <Text className="text-[11px] font-bold text-[#c75410]">
                        {scanningPorts ? "Scanning..." : "Refresh Ports"}
                      </Text>
                    </Pressable>
                  </View>
                  {serialPorts.length === 0 ? (
                    <Text className="text-xs text-[#8c634d]">
                      No COM ports found. Make sure your Bluetooth printer is turned on and paired, then tap Refresh Ports.
                    </Text>
                  ) : (
                    <View className="gap-1.5">
                      {serialPorts.map((p) => {
                        const selected = draft.serialPortName === p.portName;
                        const isBt = String(p.deviceInstanceId || "").toUpperCase().includes("BTHENUM");
                        return (
                          <Pressable
                            key={p.portId || p.portName}
                            onPress={() => handleConnectSerial(p.portName)}
                            className={`px-3 py-2 rounded-xl border flex-row items-center justify-between ${
                              selected ? "border-[#e86f1f] bg-[#fff4e8]" : "border-[#f0d9c5] bg-white"
                            }`}
                          >
                            <View className="flex-1 pr-2">
                              <Text className="text-sm font-bold text-[#2b1409]" numberOfLines={1}>
                                {p.portName}{isBt ? " (Bluetooth)" : ""}
                              </Text>
                              {p.displayName ? (
                                <Text className="text-[11px] text-[#8c634d]" numberOfLines={1}>
                                  {p.displayName}
                                </Text>
                              ) : null}
                            </View>
                            {selected ? (
                              <Text className="text-[10px] font-bold text-[#c75410]">SELECTED</Text>
                            ) : null}
                          </Pressable>
                        );
                      })}
                    </View>
                  )}
                </View>
              ) : (
                <View className="flex-row items-center justify-between">
                  <Text className="text-xs font-bold text-[#7a533e]">
                    Port Status: {serialReady ? "Connected" : "Not Connected"}
                  </Text>
                  <Pressable
                    onPress={() => handleConnectSerial()}
                    className="px-3 py-1.5 rounded-xl bg-[#e86f1f] active:bg-[#c75410]"
                  >
                    <Text className="text-xs font-bold text-white">
                      {serialReady ? "Change USB / BT Port" : "Connect USB / BT Port"}
                    </Text>
                  </Pressable>
                </View>
              )
            ) : null}

            <ErrorBanner message={errorMessage} />
            {statusMessage ? (
              <View className="p-3 rounded-xl bg-success-50 border border-success-200">
                <Text className="text-xs font-semibold text-success-700">{statusMessage}</Text>
              </View>
            ) : null}
          </ScrollView>

          <View className="flex-row gap-2 px-5 py-4 border-t border-[#f2e2d4] bg-[#fff9f3]">
            <Button label="Test Print" variant="outline" onPress={handleTestPrint} loading={testing} className="flex-1" />
            <Button label="Save" onPress={handleSave} className="flex-1" />
          </View>
        </View>
      </View>
    </Modal>
  );
}

