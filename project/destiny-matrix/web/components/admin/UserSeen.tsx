"use client";

import type { AdminUser, AdminUserSort } from "@/lib/api";
import { useAdminLocale } from "./useAdminLocale";

// the site and the app apart: the site's pulse reaches the base hourly, the app's launch at once
export const USER_SEEN_HEADS: [AdminUserSort, string][] = [["last_seen_at", "На сайте"], ["app_seen_at", "В приложении"]];

export function UserSeenCells({ user }: { user: AdminUser }) {
  const { when } = useAdminLocale();
  return <><td className="small" data-testid="user-seen-site">{when(user.last_seen_at)}</td>
    <td className="small" data-testid="user-seen-app">{when(user.app_seen_at)}</td></>;
}
