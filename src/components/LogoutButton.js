import { Pressable, Text } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useAuthStore } from "../stores/authStore";

export function LogoutButton() {
  const logout = useAuthStore((s) => s.logout);

  return (
    <Pressable
      onPress={logout}
      className="flex-row items-center gap-1.5 px-3 py-1.5 rounded-full active:opacity-80"
      style={{ backgroundColor: "#432213", borderWidth: 1, borderColor: "#6e3b22" }}
      hitSlop={8}
    >
      <Ionicons name="log-out-outline" size={14} color="#f38a3d" />
      <Text className="text-xs font-semibold text-white">Log out</Text>
    </Pressable>
  );
}
