import { useState } from "react";
import { View, Text, useWindowDimensions } from "react-native";
import Svg, { Path } from "react-native-svg";
import { Screen, Card, Badge, Button, ErrorBanner, Divider, toast } from "../../components/ui";
import { usersApi } from "../../api/users.api";
import { EditUserCard } from "./EditUserCard";

const ROLE_TONE = { admin: "info", manager: "secondary", waiter: "primary" };

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { year: "numeric", month: "long", day: "numeric" });
}

export function UserDetailsScreen({ route }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const [user, setUser] = useState(route.params.user);
  const [statusError, setStatusError] = useState(null);
  const [statusSubmitting, setStatusSubmitting] = useState(false);
  const [editModalOpen, setEditModalOpen] = useState(false);
  const isAdmin = user.role === "admin";
  const initial = user.name?.[0]?.toUpperCase() ?? "?";

  async function toggleActive() {
    setStatusError(null);
    setStatusSubmitting(true);
    try {
      const { data } = await usersApi.update(user.id, { isActive: !user.isActive });
      setUser(data);
      toast.success(data.isActive ? "User Activated" : "User Deactivated", user.name);
    } catch (err) {
      setStatusError(err.message);
      toast.error("Status Update Failed", err.message);
    } finally {
      setStatusSubmitting(false);
    }
  }

  return (
    <Screen className="bg-[#fdf4eb]">
      {/* Hero Header Banner */}
      <View
        className="rounded-2xl overflow-hidden mb-5 px-5 py-4 relative max-w-[640px]"
        style={{
          backgroundColor: "#fff9f3",
          borderWidth: 1,
          borderColor: "#f0d9c5",
        }}
      >
        <View
          pointerEvents="none"
          style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: isMobile ? 120 : 200, opacity: 0.9 }}
        >
          <Svg width="100%" height="100%" viewBox="0 0 260 96" preserveAspectRatio="none">
            <Path d="M40 0 C95 38, 165 74, 260 24 L260 96 L0 96 C80 86, 130 52, 40 0 Z" fill="#fae5d2" />
            <Path d="M110 0 C165 42, 210 58, 260 16 L260 96 L100 96 C168 78, 190 42, 110 0 Z" fill="#e86f1f" opacity={0.2} />
          </Svg>
        </View>
        <View className="flex-row items-center gap-3.5" style={{ zIndex: 2 }}>
          <View className="w-12 h-12 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
            <Text className="text-base font-extrabold" style={{ color: "#c75410" }}>{initial}</Text>
          </View>
          <View className="flex-1">
            <Text className={`${isMobile ? "text-xl" : "text-2xl"} font-extrabold`} style={{ color: "#2b1409" }}>
              {user.name}
            </Text>
            <View className="flex-row gap-1.5 mt-1 flex-wrap">
              <Badge label={user.role} tone={ROLE_TONE[user.role] ?? "brand"} />
              <Badge label={user.isActive ? "Active" : "Inactive"} tone={user.isActive ? "success" : "danger"} />
            </View>
          </View>
        </View>
      </View>

      <Card className="gap-1 mb-5 max-w-[640px] rounded-2xl border-[#f0d9c5]">
        <Text className="text-sm font-bold text-[#2b1409] mb-1">Account Information</Text>
        <Divider className="my-2" />
        <Row label="Email" value={user.email} />
        <Row label="Phone" value={user.phone} />
        <Row label="Created" value={formatDate(user.createdAt)} />
      </Card>

      {isAdmin ? (
        <View className="max-w-[640px] rounded-2xl border border-[#f0d9c5] bg-[#fff9f3] px-4 py-3">
          <Text className="text-sm text-[#7a533e]">
            Admin accounts are provisioned separately and can't be edited or deactivated from this screen.
          </Text>
        </View>
      ) : (
        <View className="max-w-[640px] gap-3">
          <ErrorBanner message={statusError} />
          <View className={isMobile ? "gap-3" : "flex-row flex-wrap gap-3"}>
            <Button label="Edit User" onPress={() => setEditModalOpen(true)} className={isMobile ? "" : "flex-1"} />
            <Button label="Reset Password" variant="secondary" onPress={() => setEditModalOpen(true)} className={isMobile ? "" : "flex-1"} />
            <Button
              label={user.isActive ? "Deactivate" : "Activate"}
              variant={user.isActive ? "danger" : "outline"}
              onPress={toggleActive}
              loading={statusSubmitting}
              className={isMobile ? "" : "flex-1"}
            />
          </View>
        </View>
      )}

      <EditUserCard
        user={user}
        visible={editModalOpen}
        onClose={() => setEditModalOpen(false)}
        onUpdated={(updated) => {
          setUser(updated);
          setEditModalOpen(false);
          toast.success("User Updated");
        }}
      />
    </Screen>
  );
}

function Row({ label, value }) {
  return (
    <View className="flex-row justify-between py-2">
      <Text className="text-sm text-[#8c634d]">{label}</Text>
      <Text className="text-sm font-semibold text-[#2b1409]">{value}</Text>
    </View>
  );
}
