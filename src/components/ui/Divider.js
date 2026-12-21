import { View } from "react-native";

export function Divider({ className = "" }) {
  return <View className={`h-px bg-[#f2e2d4] ${className}`} />;
}
