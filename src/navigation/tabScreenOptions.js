import { View } from "react-native";
import { PlatformPressable } from "@react-navigation/elements";
import { Ionicons } from "@expo/vector-icons";
import { LogoutButton } from "../components/LogoutButton";
import { PAGE_HEADER_SCREEN_OPTIONS } from "./headerOptions";

// Shared bottom-tab chrome for every role navigator — keeps Admin/Manager/
// Waiter visually identical apart from which tabs they expose.
export function buildTabScreenOptions(iconByRouteName, isWide = false) {
  return ({ route }) => ({
    headerShown: true,
    headerRight: () => <LogoutButton />,
    ...PAGE_HEADER_SCREEN_OPTIONS,
    tabBarActiveTintColor: "#ffffff",
    tabBarInactiveTintColor: "#c9ae98",
    tabBarStyle: isWide
      ? { display: "none" }
      : {
          borderTopWidth: 1,
          borderTopColor: "#4b230f",
          backgroundColor: "#2b1409",
          minHeight: 62,
        },
    tabBarButton: (props) => (
      <PlatformPressable
        {...props}
        style={[
          props.style,
          {
            justifyContent: "center",
            alignItems: "center",
            padding: 0,
          },
        ]}
      />
    ),
    tabBarLabelStyle: {
      fontSize: 11,
      fontWeight: "700",
      marginTop: 3,
      marginBottom: 0,
      textAlign: "center",
    },
    tabBarIconStyle: { width: 48, height: 28 },
    tabBarIcon: ({ focused }) => (
      <View
        style={{
          width: 44,
          height: 26,
          borderRadius: 999,
          alignItems: "center",
          justifyContent: "center",
          backgroundColor: focused ? "#e86f1f" : "transparent",
        }}
      >
        <Ionicons
          name={iconByRouteName[route.name]}
          size={19}
          color={focused ? "#ffffff" : "#c9ae98"}
        />
      </View>
    ),
  });
}
