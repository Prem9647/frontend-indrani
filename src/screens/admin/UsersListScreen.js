import { useCallback, useMemo, useState } from "react";
import { View, Text, Pressable, ScrollView, useWindowDimensions } from "react-native";
import { useFocusEffect } from "@react-navigation/native";
import { Ionicons } from "@expo/vector-icons";
import Svg, { Path } from "react-native-svg";
import { Screen, Card, Badge, LoadingIndicator, ErrorBanner, EmptyState, confirm, toast } from "../../components/ui";
import { useAsync } from "../../lib/useAsync";
import { usersApi } from "../../api/users.api";
import { AddUserCard } from "./AddUserCard";
import { EditUserCard } from "./EditUserCard";

const PAGE_SIZE = 10;
const ROLE_TONE = { admin: "info", manager: "secondary", waiter: "primary" };

function formatDate(value) {
  if (!value) return "—";
  return new Date(value).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

export function UsersListScreen({ navigation, route }) {
  const { width } = useWindowDimensions();
  const isMobile = width < 640;
  const [page, setPage] = useState(1);
  const [actionError, setActionError] = useState(null);
  const [addModalOpen, setAddModalOpen] = useState(false);
  const [addPresetRole, setAddPresetRole] = useState(undefined);
  const [editingUser, setEditingUser] = useState(null);

  // The Dashboard's Quick Actions navigate here with { openAdd, presetRole }
  // instead of driving the modal remotely — see AdminDashboardScreen.js.
  useFocusEffect(
    useCallback(() => {
      if (route.params?.openAdd) {
        setAddPresetRole(route.params.presetRole);
        setAddModalOpen(true);
        navigation.setParams({ openAdd: undefined, presetRole: undefined });
      }
    }, [route.params?.openAdd, route.params?.presetRole, navigation])
  );

  const {
    data: users,
    loading,
    error,
    refetch,
  } = useAsync(async () => {
    // Unlike the previous version of this screen, Admin accounts are shown
    // here too (read-only — see UserRow) since this design surfaces them in
    // the role breakdown and table; they're just not editable/deactivatable
    // from this UI (see seedAdmin.js — admins are provisioned out-of-band).
    const { data } = await usersApi.list();
    return data;
  }, []);

  useFocusEffect(
    useCallback(() => {
      refetch();
    }, [refetch])
  );

  const filtered = users ?? [];

  const stats = useMemo(() => {
    const all = users ?? [];
    return {
      total: all.length,
      admins: all.filter((u) => u.role === "admin").length,
      managers: all.filter((u) => u.role === "manager").length,
      waiters: all.filter((u) => u.role === "waiter").length,
      active: all.filter((u) => u.isActive).length,
      inactive: all.filter((u) => !u.isActive).length,
    };
  }, [users]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  async function confirmDeactivate(user) {
    const confirmed = await confirm({
      title: "Deactivate User",
      message: `Deactivate ${user.name}? They won't be able to sign in until reactivated.`,
      confirmLabel: "Deactivate",
      tone: "danger",
    });
    if (!confirmed) return;
    setActionError(null);
    try {
      await usersApi.update(user.id, { isActive: false });
      refetch();
      toast.success("User Deactivated", `${user.name} was deactivated.`);
    } catch (err) {
      setActionError(err.message);
      toast.error("Deactivate Failed", err.message);
    }
  }

  return (
    <Screen className="bg-[#fdf4eb]">
      {/* Hero Header Banner */}
      <View
        className="rounded-2xl overflow-hidden mb-5 px-5 py-4 relative"
        style={{
          backgroundColor: "#fff9f3",
          borderWidth: 1,
          borderColor: "#f0d9c5",
        }}
      >
        <View
          pointerEvents="none"
          style={{ position: "absolute", right: 0, top: 0, bottom: 0, width: isMobile ? 140 : 260, opacity: 0.9 }}
        >
          <Svg width="100%" height="100%" viewBox="0 0 260 96" preserveAspectRatio="none">
            <Path d="M40 0 C95 38, 165 74, 260 24 L260 96 L0 96 C80 86, 130 52, 40 0 Z" fill="#fae5d2" />
            <Path d="M110 0 C165 42, 210 58, 260 16 L260 96 L100 96 C168 78, 190 42, 110 0 Z" fill="#e86f1f" opacity={0.2} />
          </Svg>
        </View>
        <View className="flex-row flex-wrap items-center justify-between gap-3" style={{ zIndex: 2 }}>
          <View className={isMobile ? "w-full" : "flex-1 min-w-[180px]"}>
            <Text className={`${isMobile ? "text-xl" : "text-2xl"} font-extrabold`} style={{ color: "#2b1409" }}>
              User Management
            </Text>
            <Text className="text-sm mt-1" style={{ color: "#7a533e" }}>
              Oversee system access and staff permissions across all locations.
            </Text>
          </View>
          <Pressable
            onPress={() => {
              setAddPresetRole(undefined);
              setAddModalOpen(true);
            }}
            className="flex-row items-center gap-2 rounded-xl px-4 py-2.5 active:opacity-90"
            style={{ backgroundColor: "#e86f1f" }}
          >
            <Ionicons name="person-add-outline" size={16} color="#fff" />
            <Text className="text-sm font-bold text-white">Add New User</Text>
          </Pressable>
        </View>
      </View>

      <View className="flex-row flex-wrap gap-3 mb-5">
        <StatCard icon="people-outline" label="Total Users" value={stats.total} tone="primary" />
        <StatCard icon="shield-checkmark-outline" label="Admins" value={stats.admins} tone="info" />
        <StatCard icon="person-outline" label="Managers" value={stats.managers} tone="espresso" />
        <StatCard icon="restaurant-outline" label="Waiters" value={stats.waiters} tone="brand" />
        <StatCard icon="checkmark-circle-outline" label="Active" value={stats.active} tone="success" />
        <StatCard icon="ban-outline" label="Inactive" value={stats.inactive} tone="danger" />
      </View>

      {loading ? <LoadingIndicator /> : null}
      <ErrorBanner message={error ?? actionError} />
      {!loading && filtered.length === 0 ? (
        <Card className="rounded-2xl border-[#f0d9c5]">
          <EmptyState title="No users found" subtitle="Tap Add New User to create a staff account." />
        </Card>
      ) : null}

      {pageItems.length > 0 ? (
        isMobile ? (
          <Card className="!p-0 overflow-hidden mb-4 rounded-2xl border-[#f0d9c5]">
            {pageItems.map((u, idx) => (
              <MobileUserCard
                key={u.id}
                user={u}
                isFirst={idx === 0}
                onEdit={() => setEditingUser(u)}
                onDeactivate={() => confirmDeactivate(u)}
              />
            ))}
          </Card>
        ) : (
          <Card className="!p-0 overflow-hidden mb-4 rounded-2xl border-[#f0d9c5]">
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ flexGrow: 1 }}>
              <View className="w-full" style={{ flex: 1, minWidth: 760 }}>
                <View className="flex-row px-4 py-3" style={{ backgroundColor: "#fdf4eb" }}>
                  <Text className="w-14 text-xs font-bold" style={{ color: "#7a533e" }}>PROFILE</Text>
                  <Text className="flex-1 text-xs font-bold" style={{ color: "#7a533e" }}>NAME &amp; EMAIL</Text>
                  <Text className="w-32 text-xs font-bold" style={{ color: "#7a533e" }}>MOBILE</Text>
                  <Text className="w-28 text-xs font-bold" style={{ color: "#7a533e" }}>ROLE</Text>
                  <Text className="w-24 text-xs font-bold" style={{ color: "#7a533e" }}>STATUS</Text>
                  <Text className="w-28 text-xs font-bold" style={{ color: "#7a533e" }}>CREATED</Text>
                  <Text className="w-24 text-xs font-bold text-right" style={{ color: "#7a533e" }}>ACTIONS</Text>
                </View>
                {pageItems.map((u) => (
                  <UserRow
                    key={u.id}
                    user={u}
                    onEdit={() => setEditingUser(u)}
                    onDeactivate={() => confirmDeactivate(u)}
                  />
                ))}
              </View>
            </ScrollView>
          </Card>
        )
      ) : null}

      {filtered.length > 0 ? (
        <View className="flex-row items-center justify-between flex-wrap gap-3">
          <Text className="text-sm text-[#7a533e]">
            Showing {(page - 1) * PAGE_SIZE + 1}-{Math.min(page * PAGE_SIZE, filtered.length)} of {filtered.length} users
          </Text>
          <View className="flex-row flex-wrap items-center gap-1.5">
            <Pressable
              disabled={page === 1}
              onPress={() => setPage((p) => p - 1)}
              className={`p-2 rounded-lg border border-[#f0d9c5] bg-white ${page === 1 ? "opacity-40" : ""}`}
            >
              <Ionicons name="chevron-back" size={16} color="#7a533e" />
            </Pressable>
            {Array.from({ length: totalPages }, (_, i) => i + 1)
              .slice(0, 7)
              .map((p) => (
                <Pressable
                  key={p}
                  onPress={() => setPage(p)}
                  className="w-8 h-8 items-center justify-center rounded-lg"
                  style={
                    p === page
                      ? { backgroundColor: "#3b1c0e" }
                      : { backgroundColor: "#ffffff", borderWidth: 1, borderColor: "#e6cbb6" }
                  }
                >
                  <Text className="text-sm font-semibold" style={{ color: p === page ? "#ffffff" : "#4a2411" }}>
                    {p}
                  </Text>
                </Pressable>
              ))}
            <Pressable
              disabled={page === totalPages}
              onPress={() => setPage((p) => p + 1)}
              className={`p-2 rounded-lg border border-[#f0d9c5] bg-white ${page === totalPages ? "opacity-40" : ""}`}
            >
              <Ionicons name="chevron-forward" size={16} color="#7a533e" />
            </Pressable>
          </View>
        </View>
      ) : null}

      <AddUserCard
        visible={addModalOpen}
        presetRole={addPresetRole}
        onClose={() => setAddModalOpen(false)}
        onCreated={() => {
          setAddModalOpen(false);
          refetch();
          toast.success("User Added");
        }}
      />
      <EditUserCard
        user={editingUser}
        visible={!!editingUser}
        onClose={() => setEditingUser(null)}
        onUpdated={() => {
          setEditingUser(null);
          refetch();
          toast.success("User Updated");
        }}
      />
    </Screen>
  );
}

function MobileUserCard({ user, isFirst, onEdit, onDeactivate }) {
  const isAdmin = user.role === "admin";
  const initial = user.name?.[0]?.toUpperCase() ?? "?";

  return (
    <View className={`px-4 py-3.5 gap-2.5 ${isFirst ? "" : "border-t border-[#f2e2d4]"}`}>
      <View className="flex-row items-center justify-between gap-3">
        <View className="flex-row items-center gap-3 flex-1">
          <View className="w-10 h-10 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
            <Text className="text-xs font-extrabold" style={{ color: "#c75410" }}>{initial}</Text>
          </View>
          <View className="flex-1">
            <Text className="text-sm font-bold text-[#2b1409]" numberOfLines={1}>{user.name}</Text>
            <Text className="text-xs text-[#8c634d]" numberOfLines={1}>{user.email}</Text>
          </View>
        </View>
        <Badge label={user.role} tone={ROLE_TONE[user.role] ?? "brand"} />
      </View>

      <View className="flex-row items-center justify-between flex-wrap gap-2">
        <View className="flex-row items-center gap-3">
          <Text className="text-xs font-medium text-[#7a533e]">{user.phone}</Text>
          <View className="flex-row items-center gap-1.5">
            <View className={`w-1.5 h-1.5 rounded-full ${user.isActive ? "bg-success-500" : "bg-danger-500"}`} />
            <Text className={`text-xs font-semibold ${user.isActive ? "text-success-700" : "text-danger-700"}`}>
              {user.isActive ? "Active" : "Inactive"}
            </Text>
          </View>
        </View>

        <View className="flex-row items-center gap-3">
          <Pressable onPress={onEdit} hitSlop={6}>
            <Ionicons name="pencil-outline" size={16} color="#e86f1f" />
          </Pressable>
          {isAdmin ? null : (
            <Pressable onPress={onDeactivate} hitSlop={6} disabled={!user.isActive}>
              <Ionicons name="trash-outline" size={16} color={user.isActive ? "#c43a3a" : "#d9b99b"} />
            </Pressable>
          )}
        </View>
      </View>
    </View>
  );
}

function UserRow({ user, onEdit, onDeactivate }) {
  const isAdmin = user.role === "admin";
  const initial = user.name?.[0]?.toUpperCase() ?? "?";

  return (
    <View className="flex-row items-center px-4 py-3 border-t border-[#f2e2d4]">
      <View className="w-14">
        <View className="w-9 h-9 rounded-full items-center justify-center" style={{ backgroundColor: "#fde9d7" }}>
          <Text className="text-xs font-extrabold" style={{ color: "#c75410" }}>{initial}</Text>
        </View>
      </View>
      <View className="flex-1 pr-2">
        <Text className="text-sm font-semibold text-[#2b1409]">{user.name}</Text>
        <Text className="text-xs text-[#8c634d] mt-0.5">{user.email}</Text>
      </View>
      <Text className="w-32 text-sm text-[#7a533e]">{user.phone}</Text>
      <View className="w-28">
        <Badge label={user.role} tone={ROLE_TONE[user.role] ?? "brand"} />
      </View>
      <View className="w-24 flex-row items-center gap-1.5">
        <View className={`w-1.5 h-1.5 rounded-full ${user.isActive ? "bg-success-500" : "bg-danger-500"}`} />
        <Text className={`text-xs font-semibold ${user.isActive ? "text-success-700" : "text-danger-700"}`}>
          {user.isActive ? "Active" : "Inactive"}
        </Text>
      </View>
      <Text className="w-28 text-xs text-[#8c634d]">{formatDate(user.createdAt)}</Text>
      <View className="w-24 flex-row items-center justify-end gap-3">
        <Pressable onPress={onEdit} hitSlop={6}>
          <Ionicons name="pencil-outline" size={16} color="#e86f1f" />
        </Pressable>
        {isAdmin ? null : (
          <Pressable onPress={onDeactivate} hitSlop={6} disabled={!user.isActive}>
            <Ionicons name="trash-outline" size={16} color={user.isActive ? "#c43a3a" : "#d9b99b"} />
          </Pressable>
        )}
      </View>
    </View>
  );
}

const STAT_TONE = {
  primary: { circleBg: "#e86f1f", wave: "#e86f1f" },
  espresso: { circleBg: "#3b1c0e", wave: "#6e3b22" },
  brand: { circleBg: "#4a2411", wave: "#8c5332" },
  info: { circleBg: "#2471c1", wave: "#2471c1" },
  success: { circleBg: "#059669", wave: "#10b981" },
  danger: { circleBg: "#c43a3a", wave: "#c43a3a" },
};

function StatCard({ icon, label, value, tone = "brand" }) {
  const t = STAT_TONE[tone] ?? STAT_TONE.brand;
  return (
    <Card className="flex-1 min-w-[140px] p-4 rounded-2xl relative overflow-hidden border-[#f0d9c5]">
      <View
        pointerEvents="none"
        style={{ position: "absolute", right: 0, bottom: 0, width: 110, height: 46, opacity: 0.16 }}
      >
        <Svg width="100%" height="100%" viewBox="0 0 110 46" preserveAspectRatio="none">
          <Path d="M0 40 C35 22, 70 42, 110 10 L110 46 L0 46 Z" fill={t.wave} />
        </Svg>
      </View>
      <View
        className="w-10 h-10 rounded-full items-center justify-center mb-3"
        style={{ backgroundColor: t.circleBg, zIndex: 2 }}
      >
        <Ionicons name={icon} size={18} color="#ffffff" />
      </View>
      <Text className="text-xs font-medium mb-1" style={{ color: "#7a533e", zIndex: 2 }}>
        {label}
      </Text>
      <Text className="text-2xl font-extrabold" style={{ color: "#2b1409", zIndex: 2 }}>
        {value}
      </Text>
    </Card>
  );
}
