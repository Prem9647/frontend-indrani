import { useState } from "react";
import { View, Text, TextInput, Platform } from "react-native";

// Plain controlled text field — pair with react-hook-form's <Controller>
// (value/onChange/onBlur passed straight through) rather than building a
// separate RHF-aware wrapper.
export function TextField({
  label,
  value,
  onChangeText,
  onBlur,
  error,
  placeholder,
  secureTextEntry = false,
  keyboardType = "default",
  autoCapitalize = "none",
  className = "",
}) {
  const [focused, setFocused] = useState(false);

  return (
    <View className={className}>
      {label ? <Text className="text-xs font-bold uppercase tracking-wider text-[#7a533e] mb-1.5">{label}</Text> : null}
      <TextInput
        value={value}
        onChangeText={onChangeText}
        onFocus={() => setFocused(true)}
        onBlur={(e) => {
          setFocused(false);
          onBlur?.(e);
        }}
        placeholder={placeholder}
        placeholderTextColor="#b08d77"
        secureTextEntry={secureTextEntry}
        keyboardType={keyboardType}
        autoCapitalize={autoCapitalize}
        className="border rounded-xl px-3.5 py-3 text-base text-[#2b1409]"
        style={[
          {
            backgroundColor: focused ? "#ffffff" : "#fdf4eb",
            borderColor: error ? "#c43a3a" : focused ? "#e86f1f" : "#f0d9c5",
            borderWidth: 1.5,
          },
          Platform.OS === "web" ? { outlineStyle: "none" } : undefined,
        ]}
      />
      {error ? <Text className="text-xs font-medium text-[#c43a3a] mt-1">{error}</Text> : null}
    </View>
  );
}
