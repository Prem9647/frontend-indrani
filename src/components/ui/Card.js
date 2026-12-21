import { View } from "react-native";

export function Card({ children, className = "", style }) {
  return (
    <View
      className={`bg-white border border-[#f0d9c5] rounded-2xl p-4 shadow-md shadow-[#2b1409]/10 ${className}`}
      style={[{ elevation: 3 }, style]}
    >
      {children}
    </View>
  );
}
