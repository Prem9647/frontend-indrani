import { useWindowDimensions } from "react-native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import { LogoutButton } from "../components/LogoutButton";
import { WaiterShell } from "./WaiterShell";
import { WIDE_BREAKPOINT } from "./AdminShell";
import { PAGE_HEADER_SCREEN_OPTIONS } from "./headerOptions";
import { WaiterTablesScreen } from "../screens/waiter/WaiterTablesScreen";
import { TableOrdersScreen } from "../screens/waiter/TableOrdersScreen";
import { NewOrderScreen } from "../screens/waiter/NewOrderScreen";

const Stack = createNativeStackNavigator();

function withWaiterTablesShell(Component, redirectTablesToRoot = false) {
  return function WrappedWithShell({ navigation, route }) {
    const shellNavigation = redirectTablesToRoot
      ? {
          ...navigation,
          navigate: (name, params) => {
            if (name === "Tables" && !params) {
              navigation.navigate("TablesList");
              return;
            }
            navigation.navigate(name, params);
          },
        }
      : navigation;

    return (
      <WaiterShell activeRoute="Tables" navigation={shellNavigation}>
        <Component navigation={navigation} route={route} />
      </WaiterShell>
    );
  };
}

const TablesListWithShell = withWaiterTablesShell(WaiterTablesScreen);
const TableOrdersWithShell = withWaiterTablesShell(TableOrdersScreen, true);
const NewOrderWithShell = withWaiterTablesShell(NewOrderScreen, true);

// Nested inside the "Tables" tab so tapping a table can push the order
// screen without leaving the Waiter tab bar. See WaiterNavigator.js. On
// narrow, the root (list) screen's native header (title + Log out, styled to
// match every other page — see headerOptions.js) is the only header; on
// wide, WaiterShell's persistent Sidebar/TopBar replaces it, matching
// Admin/Manager's stacks. NewOrder draws its own back button + title (see
// NewOrderScreen.js) so its native header is hidden on wide screens to avoid a
// duplicate one.
export function WaiterTablesStack() {
  const { width } = useWindowDimensions();
  const isWide = width >= WIDE_BREAKPOINT;

  return (
    <Stack.Navigator
      screenOptions={{
        ...PAGE_HEADER_SCREEN_OPTIONS,
        headerBackVisible: false,
        headerRight: () => <LogoutButton />,
      }}
    >
      <Stack.Screen
        name="TablesList"
        component={TablesListWithShell}
        options={isWide ? { headerShown: false } : { title: "Tables" }}
      />
      <Stack.Screen name="TableOrders" component={TableOrdersWithShell} options={{ title: "Table Orders", headerShown: !isWide }} />
      <Stack.Screen name="NewOrder" component={NewOrderWithShell} options={{ title: "Table", headerShown: !isWide }} />
    </Stack.Navigator>
  );
}
