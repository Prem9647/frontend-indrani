import { Pressable, Text, ActivityIndicator } from "react-native";
import { colors } from "../../theme/colors";

// Variant → full static class strings so Tailwind's content scanner sees
// every combination regardless of which variant a screen actually uses.
const VARIANTS = {
  primary: {
    container: "bg-[#e86f1f] active:bg-[#c75410]",
    text: "text-white",
    spinner: colors.white,
  },
  secondary: {
    container: "bg-[#3b1c0e] active:bg-[#2b1409]",
    text: "text-white",
    spinner: colors.white,
  },
  outline: {
    container: "bg-[#fff9f3] border border-[#f0d9c5] active:bg-[#fde9d7]",
    text: "text-[#2b1409]",
    spinner: "#2b1409",
  },
  danger: {
    container: "bg-[#c43a3a] active:bg-[#9c1616]",
    text: "text-white",
    spinner: colors.white,
  },
};

export function Button({
  label,
  onPress,
  variant = "primary",
  loading = false,
  disabled = false,
  className = "",
}) {
  const styles = VARIANTS[variant] ?? VARIANTS.primary;
  const isDisabled = disabled || loading;

  return (
    <Pressable
      onPress={onPress}
      disabled={isDisabled}
      className={`flex-row items-center justify-center rounded-xl px-4 py-3 ${styles.container} ${
        isDisabled ? "opacity-50" : ""
      } ${className}`}
    >
      {loading ? (
        <ActivityIndicator size="small" color={styles.spinner} />
      ) : (
        <Text className={`text-base font-bold ${styles.text}`}>{label}</Text>
      )}
    </Pressable>
  );
}
