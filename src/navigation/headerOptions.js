import { View, Text, Pressable } from "react-native";
import { getHeaderTitle } from "@react-navigation/elements";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { LogoutButton } from "../components/LogoutButton";

const MOBILE_HEADER_HEIGHT = 60;

// Unified mobile header component rendered by both bottom-tab and native-stack
// navigators so every mobile page shares the exact same height, padding,
// typography, colors, and right-aligned Log out button (no logo on mobile).
export function MobilePageHeader({ options, route, navigation, back }) {
  const insets = useSafeAreaInsets();
  const title = getHeaderTitle(options, route.name);
  const showBack = Boolean(back) && options.headerBackVisible !== false;

  return (
    <View
      style={{
        backgroundColor: "#2b1409",
        borderBottomWidth: 1,
        borderBottomColor: "#4b230f",
        paddingTop: insets.top,
      }}
    >
      <View
        className="flex-row items-center justify-between px-4"
        style={{ height: MOBILE_HEADER_HEIGHT }}
      >
        <View className="flex-row items-center flex-1 mr-3" style={{ gap: 10 }}>
          {showBack ? (
            <Pressable
              onPress={() => navigation.goBack()}
              className="w-8 h-8 rounded-full items-center justify-center active:opacity-80"
              style={{ backgroundColor: "#432213", borderWidth: 1, borderColor: "#6e3b22" }}
              hitSlop={8}
            >
              <Ionicons name="arrow-back" size={16} color="#f38a3d" />
            </Pressable>
          ) : null}
          <Text
            numberOfLines={1}
            style={{
              fontSize: 19,
              fontWeight: "800",
              color: "#ffffff",
              flexShrink: 1,
            }}
          >
            {title}
          </Text>
        </View>

        {options.headerRight ? (
          options.headerRight({ tintColor: "#f38a3d", canGoBack: Boolean(back) })
        ) : (
          <LogoutButton />
        )}
      </View>
    </View>
  );
}

// Shared header options for every mobile page (Dashboard, Tables, Menu,
// Billing, Analytics, Users): deep roasted espresso header with crisp white
// title and terracotta Logout pill on the right, uniform across all pages.
export const PAGE_HEADER_SCREEN_OPTIONS = {
  headerTitleStyle: { fontSize: 19, fontWeight: "800", color: "#ffffff" },
  headerTitleAlign: "left",
  headerTintColor: "#f38a3d",
  headerShadowVisible: false,
  headerStyle: {
    backgroundColor: "#2b1409",
    borderBottomWidth: 1,
    borderBottomColor: "#4b230f",
  },
  header: (props) => {
    if (props.options?.headerShown === false) return null;
    return <MobilePageHeader {...props} />;
  },
};
