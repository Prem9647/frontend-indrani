import { useEffect, useRef, useState } from "react";
import { Animated, Platform, Pressable, Text, View, useWindowDimensions } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";

const TONE_META = {
  success: {
    bar: "#059669",
    badgeBg: "#d1fae5",
    iconColor: "#047857",
    icon: "checkmark-circle",
  },
  error: {
    bar: "#c43a3a",
    badgeBg: "#fee2e2",
    iconColor: "#b91c1c",
    icon: "alert-circle",
  },
  warning: {
    bar: "#e86f1f",
    badgeBg: "#fde9d7",
    iconColor: "#c75410",
    icon: "warning",
  },
  info: {
    bar: "#3b1c0e",
    badgeBg: "#f7e6d7",
    iconColor: "#3b1c0e",
    icon: "information-circle",
  },
};

let nextToastId = 1;
let toastsState = [];
const listeners = new Set();

function notify() {
  const snapshot = [...toastsState];
  for (const listener of listeners) {
    listener(snapshot);
  }
}

function dismissToast(id) {
  toastsState = toastsState.filter((t) => t.id !== id);
  notify();
}

function showToast({ type = "info", title, message, duration }) {
  const resolvedDuration = duration ?? (type === "error" ? 4500 : 3200);
  const id = nextToastId++;
  const entry = {
    id,
    type,
    title: String(title || ""),
    message: message ? String(message) : "",
    duration: resolvedDuration,
  };
  // Keep at most 4 stacked toast cards visible at once.
  toastsState = [entry, ...toastsState].slice(0, 4);
  notify();
  return id;
}

export const toast = {
  show: showToast,
  dismiss: dismissToast,
  success: (title, message, duration) => showToast({ type: "success", title, message, duration }),
  error: (title, message, duration) => showToast({ type: "error", title, message, duration }),
  warning: (title, message, duration) => showToast({ type: "warning", title, message, duration }),
  info: (title, message, duration) => showToast({ type: "info", title, message, duration }),
};

function ToastCard({ item, onDismiss }) {
  const meta = TONE_META[item.type] ?? TONE_META.info;
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(-16)).current;
  const progress = useRef(new Animated.Value(1)).current;
  const dismissedRef = useRef(false);

  function closeWithAnimation() {
    if (dismissedRef.current) return;
    dismissedRef.current = true;
    Animated.parallel([
      Animated.timing(opacity, { toValue: 0, duration: 180, useNativeDriver: false }),
      Animated.timing(translateY, { toValue: -12, duration: 180, useNativeDriver: false }),
    ]).start(() => onDismiss(item.id));
  }

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, { toValue: 1, duration: 220, useNativeDriver: false }),
      Animated.spring(translateY, { toValue: 0, friction: 8, tension: 80, useNativeDriver: false }),
    ]).start();

    Animated.timing(progress, {
      toValue: 0,
      duration: item.duration,
      useNativeDriver: false,
    }).start();

    const timer = setTimeout(closeWithAnimation, item.duration);
    return () => clearTimeout(timer);
  }, [item.id, item.duration]);

  const progressWidth = progress.interpolate({
    inputRange: [0, 1],
    outputRange: ["0%", "100%"],
  });

  return (
    <Animated.View
      style={{
        opacity,
        transform: [{ translateY }],
        backgroundColor: "#ffffff",
        borderRadius: 14,
        borderWidth: 1,
        borderColor: "#f0d9c5",
        overflow: "hidden",
        ...(Platform.OS === "web"
          ? { boxShadow: "0px 8px 16px rgba(43, 20, 9, 0.16)" }
          : {
              shadowColor: "#2b1409",
              shadowOffset: { width: 0, height: 8 },
              shadowOpacity: 0.16,
              shadowRadius: 16,
              elevation: 8,
            }),
      }}
    >
      <View className="flex-row items-start px-3.5 py-3">
        <View
          style={{
            position: "absolute",
            left: 0,
            top: 0,
            bottom: 0,
            width: 4,
            backgroundColor: meta.bar,
          }}
        />
        <View
          className="w-8 h-8 rounded-full items-center justify-center ml-1 mr-3 mt-0.5"
          style={{ backgroundColor: meta.badgeBg }}
        >
          <Ionicons name={meta.icon} size={18} color={meta.iconColor} />
        </View>
        <View className="flex-1 pr-2">
          <Text className="text-sm font-extrabold" style={{ color: "#2b1409" }}>
            {item.title}
          </Text>
          {item.message ? (
            <Text className="text-xs mt-0.5 leading-4" style={{ color: "#7a533e" }}>
              {item.message}
            </Text>
          ) : null}
        </View>
        <Pressable onPress={closeWithAnimation} hitSlop={8} className="p-0.5">
          <Ionicons name="close" size={16} color="#8c634d" />
        </Pressable>
      </View>
      <View style={{ height: 3, backgroundColor: "#fdf4eb", width: "100%" }}>
        <Animated.View style={{ height: 3, backgroundColor: meta.bar, width: progressWidth }} />
      </View>
    </Animated.View>
  );
}

export function ToastHost() {
  const [items, setItems] = useState(toastsState);
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const isWide = width >= 640;

  useEffect(() => {
    listeners.add(setItems);
    return () => listeners.delete(setItems);
  }, []);

  if (items.length === 0) return null;

  return (
    <View
      pointerEvents="box-none"
      style={{
        position: Platform.OS === "web" ? "fixed" : "absolute",
        top: insets.top + 14,
        right: isWide ? 20 : 14,
        left: isWide ? undefined : 14,
        width: isWide ? 360 : undefined,
        zIndex: 9999,
        gap: 10,
      }}
    >
      {items.map((item) => (
        <ToastCard key={item.id} item={item} onDismiss={dismissToast} />
      ))}
    </View>
  );
}

