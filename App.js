import "./global.css";
import { View, ActivityIndicator } from "react-native";
import { useFonts } from "expo-font";
import { StatusBar } from "expo-status-bar";
import { SafeAreaProvider } from "react-native-safe-area-context";
import { NavigationContainer } from "@react-navigation/native";
import { RootNavigator } from "./src/navigation/RootNavigator";
import { AppUpdatePrompt, ConfirmHost, ToastHost } from "./src/components/ui";

export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    ionicons: require("./assets/fonts/Ionicons.ttf"),
  });

  if (!fontsLoaded && !fontError) {
    return (
      <SafeAreaProvider>
        <View className="flex-1 items-center justify-center bg-[#faf4ec]">
          <ActivityIndicator size="small" color="#e86f1f" />
        </View>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <StatusBar style="dark" />
        <RootNavigator />
      </NavigationContainer>
      <AppUpdatePrompt />
      <ConfirmHost />
      <ToastHost />
    </SafeAreaProvider>
  );
}
