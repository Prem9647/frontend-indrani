import { View, Text, Pressable, Image } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Defs, LinearGradient, Stop, Rect } from "react-native-svg";
import { useAuthStore } from "../stores/authStore";

// Persistent left rail for wide (web/tablet) screens, shared by every role's
// Shell (AdminShell.js, ManagerShell.js, WaiterShell.js) — parameterized by `routes`.
export function Sidebar({ routes, activeRoute, navigation }) {
  const logout = useAuthStore((s) => s.logout);

  return (
    <View className="w-[240px] h-full relative overflow-hidden" style={{ backgroundColor: "#2b1409" }}>
      <View className="flex-1 p-4 gap-2" style={{ zIndex: 2 }}>
        {routes.map((route) => {
          const isActive = activeRoute === route.name;
          return (
            <Pressable
              key={route.name}
              onPress={() => navigation.navigate(route.name)}
              className="flex-row items-center gap-3.5 px-4 py-3 rounded-xl"
              style={
                isActive
                  ? { backgroundColor: "#e86f1f" }
                  : { backgroundColor: "transparent" }
              }
            >
              <Ionicons name={route.icon} size={19} color={isActive ? "#ffffff" : "#d8bfa9"} />
              <Text
                className="text-sm font-semibold"
                style={{ color: isActive ? "#ffffff" : "#ead9ca" }}
              >
                {route.name}
              </Text>
            </Pressable>
          );
        })}
      </View>

      {/* Prawn & warm wave artwork at the bottom of the sidebar with smooth top edge fade */}
      <View
        pointerEvents="none"
        style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 283, alignItems: "center" }}
      >
        <Image
          source={require("../../assets/sidebar-art.png")}
          style={{ width: 240, height: 283 }}
          resizeMode="cover"
        />
        <Svg
          width={240}
          height={64}
          viewBox="0 0 240 64"
          style={{ position: "absolute", top: 0, left: 0 }}
        >
          <Defs>
            <LinearGradient id="sidebarArtFade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0%" stopColor="#2b1409" stopOpacity="1" />
              <Stop offset="45%" stopColor="#2b1409" stopOpacity="0.65" />
              <Stop offset="100%" stopColor="#2b1409" stopOpacity="0" />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="240" height="64" fill="url(#sidebarArtFade)" />
        </Svg>
      </View>

      <View className="p-4" style={{ zIndex: 2 }}>
        <Pressable
          onPress={logout}
          className="w-full flex-row items-center justify-center gap-2 px-4 py-3 rounded-xl"
          style={{ backgroundColor: "rgba(43, 20, 9, 0.85)", borderWidth: 1, borderColor: "#6e3b22" }}
        >
          <Ionicons name="log-out-outline" size={18} color="#f38a3d" />
          <Text className="text-sm font-semibold text-white">Sign Out</Text>
        </Pressable>
      </View>
    </View>
  );
}
