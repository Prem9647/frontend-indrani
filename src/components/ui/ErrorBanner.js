import { View, Text } from "react-native";

// Inline, non-blocking error surface for form-level / request-level
// failures — the API error envelope's `error.message` is human-readable by
// design (see .claude/skills/api-design/skill.md), so it's shown as-is.
export function ErrorBanner({ message }) {
  if (!message) return null;

  return (
    <View className="bg-[#fef2f2] border border-[#fecaca] rounded-xl px-3.5 py-3">
      <Text className="text-xs font-semibold text-[#b91c1c]">{message}</Text>
    </View>
  );
}
