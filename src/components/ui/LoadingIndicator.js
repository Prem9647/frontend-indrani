import { View, ActivityIndicator, Text } from "react-native";

export function LoadingIndicator({ label, fullScreen = false }) {
  return (
    <View className={`items-center justify-center ${fullScreen ? "flex-1 bg-[#fdf4eb]" : "py-10"}`}>
      <ActivityIndicator size="large" color="#e86f1f" />
      {label ? <Text className="text-sm text-[#8c634d] mt-3">{label}</Text> : null}
    </View>
  );
}
