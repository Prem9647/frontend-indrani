import { View, Text, Image } from "react-native";
import { useAuthStore } from "../stores/authStore";

// Persistent app-shell header for wide (web/tablet) screens, shared by every
// role's Shell (AdminShell.js, ManagerShell.js, WaiterShell.js).
export function TopBar() {
  const user = useAuthStore((s) => s.user);
  const initial = user?.name?.[0]?.toUpperCase() ?? "A";

  return (
    <View
      className="w-full flex-row items-center justify-between px-6 h-16"
      style={{ backgroundColor: "#2b1409" }}
    >
      <View className="flex-row items-center gap-3">
        <View
          className="rounded-xl px-1.5 py-1 items-center justify-center"
          style={{ backgroundColor: "rgba(255, 248, 242, 0.96)" }}
        >
          <Image source={require("../../assets/logo.png")} style={{ width: 40, height: 36 }} resizeMode="contain" />
        </View>
        <View>
          <Text className="text-base font-extrabold tracking-wide text-white leading-none">
            INDRANI MESS
          </Text>
          <Text
            className="text-[10px] font-bold tracking-wider mt-1 uppercase"
            style={{ color: "#f38a3d" }}
          >
            Seafood Restaurant
          </Text>
        </View>
      </View>

      <Text
        className="hidden md:flex text-sm italic font-medium"
        style={{ color: "#e6cbb6" }}
      >
        Fresh Seafood, Great Taste...
      </Text>

      <View className="flex-row items-center gap-3">
        <View
          className="flex-row items-center gap-3 px-3 py-1.5 rounded-full"
          style={{ backgroundColor: "#432213", borderWidth: 1, borderColor: "#6e3b22" }}
        >
          <View className="items-end">
            <Text className="text-sm font-semibold text-white leading-none">{user?.name ?? "Admin"}</Text>
            <Text className="text-[11px] font-medium mt-1 capitalize" style={{ color: "#e6cbb6" }}>
              {user?.role ?? "admin"}
            </Text>
          </View>
          <View
            className="w-9 h-9 rounded-full items-center justify-center"
            style={{ backgroundColor: "#e86f1f" }}
          >
            <Text className="text-sm font-bold text-white">{initial}</Text>
          </View>
        </View>
      </View>
    </View>
  );
}
