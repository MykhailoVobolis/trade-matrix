import type { Metadata } from "next";

import { SettingsScreen } from "@/components/settings/settings-screen";

export const metadata: Metadata = {
  title: "Admin Panel | Settings",
};

export default function SettingsAdminPage() {
  return <SettingsScreen currentTab="admin" />;
}
