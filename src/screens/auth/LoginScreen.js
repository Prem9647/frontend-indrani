import { useEffect, useState } from "react";
import { View, Text, TextInput, Pressable, KeyboardAvoidingView, Platform, Image, ScrollView } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import Svg, { Defs, LinearGradient, Stop, Rect, Path } from "react-native-svg";
import { User, Lock, Eye, EyeOff, LogIn, Check, Tv } from "lucide-react-native";
import { useAuthStore } from "../../stores/authStore";
import { loginSchema } from "../../schemas/auth.schema";
import appConfig from "../../../app.json";

const APP_VERSION = appConfig?.expo?.version || "1.1.0";

const MUTED_ICON = "#8c634d";
const FOCUS_ICON = "#e86f1f";
const PLACEHOLDER_COLOR = "#b08d77";

function ScreenBackground() {
  return (
    <View
      pointerEvents="none"
      style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: 0, overflow: "hidden" }}
    >
      <Svg width="100%" height="100%" preserveAspectRatio="none">
        <Defs>
          <LinearGradient id="loginWarmBg" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#fde9d7" />
            <Stop offset="50%" stopColor="#fdf4eb" />
            <Stop offset="100%" stopColor="#fff9f3" />
          </LinearGradient>
        </Defs>
        <Rect width="100%" height="100%" fill="url(#loginWarmBg)" />
      </Svg>

      {/* Top warm terracotta & peach decorative waves — full width */}
      <View style={{ position: "absolute", top: 0, left: 0, right: 0, height: 120 }}>
        <Svg width="100%" height="100%" viewBox="0 0 1440 160" preserveAspectRatio="none">
          <Path
            d="M0,0 L1440,0 L1440,85 C1120,150 760,20 380,105 C170,150 65,120 0,92 Z"
            fill="#f5a96b"
            opacity="0.28"
          />
          <Path
            d="M0,0 L1440,0 L1440,52 C1120,115 760,10 390,74 C180,110 70,88 0,62 Z"
            fill="#e86f1f"
            opacity="0.18"
          />
        </Svg>
      </View>

      {/* Bottom warm peach waves — full width */}
      <View style={{ position: "absolute", bottom: 0, left: 0, right: 0, height: 110 }}>
        <Svg width="100%" height="100%" viewBox="0 0 1440 160" preserveAspectRatio="none">
          <Path
            d="M0,95 C320,20 680,140 1060,75 C1240,45 1360,65 1440,88 L1440,160 L0,160 Z"
            fill="#f5a96b"
            opacity="0.24"
          />
          <Path
            d="M0,122 C360,75 720,156 1120,108 C1280,88 1380,104 1440,120 L1440,160 L0,160 Z"
            fill="#e86f1f"
            opacity="0.15"
          />
        </Svg>
      </View>
    </View>
  );
}

function InputField({ icon, focusedIcon, value, onChangeText, placeholder, secureTextEntry, keyboardType, rightElement }) {
  const [isFocused, setIsFocused] = useState(false);

  return (
    <View
      className="flex-row items-center rounded-xl overflow-hidden pl-3.5 pr-3"
      style={{
        backgroundColor: isFocused ? "#ffffff" : "#fdf4eb",
        borderColor: isFocused ? "#e86f1f" : "#f0d9c5",
        borderWidth: 1.5,
      }}
    >
      <View className="mr-2.5">{isFocused && focusedIcon ? focusedIcon : icon}</View>
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setIsFocused(true)}
        onBlur={() => setIsFocused(false)}
        placeholder={placeholder}
        placeholderTextColor={PLACEHOLDER_COLOR}
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize="none"
        className="flex-1 py-3.5 text-base text-[#2b1409]"
        style={
          Platform.OS === "web"
            ? { outlineStyle: "none", backgroundColor: "transparent" }
            : undefined
        }
      />
      {rightElement ? <View className="ml-2">{rightElement}</View> : null}
    </View>
  );
}

export function LoginScreen({ navigation }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [keepSignedIn, setKeepSignedIn] = useState(false);
  const [formError, setFormError] = useState("");

  useEffect(() => {
    if (Platform.OS !== "web" || typeof document === "undefined") return;
    const styleId = "indrani-login-autofill-fix";
    if (document.getElementById(styleId)) return;
    const style = document.createElement("style");
    style.id = styleId;
    style.textContent = `
      input:-webkit-autofill,
      input:-webkit-autofill:hover,
      input:-webkit-autofill:focus,
      input:-webkit-autofill:active {
        -webkit-box-shadow: 0 0 0 1000px #fdf4eb inset !important;
        -webkit-text-fill-color: #2b1409 !important;
        caret-color: #2b1409 !important;
        transition: background-color 5000s ease-in-out 0s;
      }
      input:-webkit-autofill:focus {
        -webkit-box-shadow: 0 0 0 1000px #ffffff inset !important;
      }
    `;
    document.head.appendChild(style);
  }, []);

  const login = useAuthStore((s) => s.login);
  const clearAuthError = useAuthStore((s) => s.clearError);
  const status = useAuthStore((s) => s.status);
  const authError = useAuthStore((s) => s.error);
  const isSubmitting = status === "loading";

  const handleEmailChange = (text) => {
    setEmail(text);
    if (formError) setFormError("");
    if (authError) clearAuthError();
  };

  const handlePasswordChange = (text) => {
    setPassword(text);
    if (formError) setFormError("");
    if (authError) clearAuthError();
  };

  const handleLogin = async () => {
    const result = loginSchema.safeParse({ email, password });
    if (!result.success) {
      setFormError(result.error.issues[0].message);
      return;
    }
    setFormError("");
    try {
      await login(result.data.email, result.data.password);
    } catch (err) {
      setFormError(err?.message || "Incorrect email or password");
    }
  };

  return (
    <View className="flex-1 bg-[#fdf4eb]">
      <ScreenBackground />
      <SafeAreaView className="flex-1">
        <KeyboardAvoidingView
          behavior={Platform.OS === "ios" ? "padding" : undefined}
          className="flex-1"
        >
          <ScrollView
            contentContainerStyle={{
              flexGrow: 1,
              alignItems: "center",
              justifyContent: "center",
              paddingHorizontal: 20,
              paddingVertical: 28,
            }}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* Brand Medallion & Wordmark */}
            <View className="items-center mb-6">
              <View
                className="rounded-2xl p-2.5 items-center justify-center mb-3"
                style={{
                  backgroundColor: "#fff9f3",
                  borderWidth: 1.5,
                  borderColor: "#f0d9c5",
                  ...(Platform.OS === "web"
                    ? { boxShadow: "0px 6px 12px rgba(43, 20, 9, 0.14)" }
                    : {
                        shadowColor: "#2b1409",
                        shadowOffset: { width: 0, height: 6 },
                        shadowOpacity: 0.14,
                        shadowRadius: 12,
                        elevation: 4,
                      }),
                }}
              >
                <Image
                  source={require("../../../assets/logo.png")}
                  style={{ width: 84, height: 84 }}
                  resizeMode="contain"
                />
              </View>
              <Text className="text-xl font-extrabold tracking-wide text-[#2b1409] uppercase">
                INDRANI MESS
              </Text>
              <Text
                className="text-[11px] font-bold tracking-widest mt-0.5 uppercase"
                style={{ color: "#c75410" }}
              >
                Seafood Restaurant
              </Text>
              <Text className="text-xs italic font-medium text-[#7a533e] mt-1">
                Fresh Seafood, Great Taste...
              </Text>
            </View>

            {/* Login Card */}
            <View
              className="w-full max-w-[400px] bg-[#fff9f3] rounded-3xl px-7 py-7 overflow-hidden"
              style={{
                borderWidth: 1,
                borderColor: "#f0d9c5",
                ...(Platform.OS === "web"
                  ? { boxShadow: "0px 10px 20px rgba(43, 20, 9, 0.10)" }
                  : {
                      shadowColor: "#2b1409",
                      shadowOffset: { width: 0, height: 10 },
                      shadowOpacity: 0.1,
                      shadowRadius: 20,
                      elevation: 6,
                    }),
              }}
            >
              <View className="mb-6 items-center">
                <Text className="text-2xl font-extrabold text-[#2b1409] text-center">Welcome back</Text>
                <Text className="text-sm text-[#7a533e] text-center mt-1">
                  Enter your credentials to access your dashboard.
                </Text>
              </View>

              {/* Email */}
              <View className="mb-4">
                <Text className="text-xs font-bold uppercase tracking-wider text-[#7a533e] mb-2">
                  Email
                </Text>
                <InputField
                  icon={<User size={18} color={MUTED_ICON} />}
                  focusedIcon={<User size={18} color={FOCUS_ICON} />}
                  value={email}
                  onChangeText={handleEmailChange}
                  placeholder="Enter your email"
                  keyboardType="email-address"
                />
              </View>

              {/* Password */}
              <View className="mb-5">
                <Text className="text-xs font-bold uppercase tracking-wider text-[#7a533e] mb-2">
                  Password
                </Text>
                <InputField
                  icon={<Lock size={18} color={MUTED_ICON} />}
                  focusedIcon={<Lock size={18} color={FOCUS_ICON} />}
                  value={password}
                  onChangeText={handlePasswordChange}
                  placeholder="••••••••"
                  secureTextEntry={!showPassword}
                  rightElement={
                    <Pressable onPress={() => setShowPassword((v) => !v)} hitSlop={8}>
                      {showPassword ? (
                        <EyeOff size={18} color={MUTED_ICON} />
                      ) : (
                        <Eye size={18} color={MUTED_ICON} />
                      )}
                    </Pressable>
                  }
                />
              </View>

              {/* Keep me signed in */}
              <Pressable
                onPress={() => setKeepSignedIn((v) => !v)}
                className="flex-row items-center mb-6"
                hitSlop={4}
              >
                <View
                  className="w-5 h-5 rounded-md items-center justify-center mr-2.5"
                  style={{
                    backgroundColor: keepSignedIn ? "#e86f1f" : "#ffffff",
                    borderWidth: 1.5,
                    borderColor: keepSignedIn ? "#e86f1f" : "#d9b99b",
                  }}
                >
                  {keepSignedIn ? <Check size={13} color="#FFFFFF" strokeWidth={3} /> : null}
                </View>
                <Text className="text-sm font-medium text-[#5c3a28]">Keep me signed in</Text>
              </Pressable>

              {(formError || authError) ? (
                <View className="rounded-xl border border-[#fecaca] bg-[#fef2f2] px-3.5 py-2.5 mb-5">
                  <Text className="text-xs font-semibold text-[#b91c1c] text-center">
                    {formError || authError}
                  </Text>
                </View>
              ) : null}

              {/* Login button */}
              <Pressable
                onPress={handleLogin}
                disabled={isSubmitting}
                className={`flex-row items-center justify-center gap-2 rounded-xl py-4 ${
                  isSubmitting ? "opacity-60" : "active:opacity-90"
                }`}
                style={{
                  backgroundColor: "#e86f1f",
                  ...(Platform.OS === "web"
                    ? { boxShadow: "0px 4px 8px rgba(199, 84, 16, 0.28)" }
                    : {
                        shadowColor: "#c75410",
                        shadowOffset: { width: 0, height: 4 },
                        shadowOpacity: 0.28,
                        shadowRadius: 8,
                        elevation: 3,
                      }),
                }}
              >
                <Text className="text-base font-bold text-white">
                  {isSubmitting ? "Signing in..." : "Login"}
                </Text>
                <LogIn size={18} color="#FFFFFF" strokeWidth={2.5} />
              </Pressable>
            </View>

            {/* Kitchen Display shortcut */}
            <Pressable
              onPress={() => navigation.navigate("KitchenDisplay")}
              className="flex-row items-center gap-2 mt-6 px-4 py-2.5 rounded-full active:opacity-80"
              style={{
                backgroundColor: "#fff9f3",
                borderWidth: 1,
                borderColor: "#f0d9c5",
              }}
              hitSlop={8}
            >
              <Tv size={15} color="#c75410" />
              <Text className="text-xs font-bold text-[#2b1409]">View Kitchen Display</Text>
            </Pressable>

            <Text className="text-[11px] font-medium text-[#8c634d] mt-4">
              Version {APP_VERSION}
            </Text>
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    </View>
  );
}
