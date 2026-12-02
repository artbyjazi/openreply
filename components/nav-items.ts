import type { ComponentType, SVGProps } from "react";
import {
  ActivityIcon,
  ChartIcon,
  HomeIcon,
  InboxIcon,
  ListIcon,
  MailIcon,
  SettingsIcon,
  ZapIcon,
} from "@/components/ui/icons";

export interface NavItem {
  label: string;
  href: string;
  icon: ComponentType<SVGProps<SVGSVGElement>>;
}

export const NAV_ITEMS: NavItem[] = [
  { label: "Home", href: "/dashboard", icon: HomeIcon },
  { label: "Campaigns", href: "/campaigns", icon: ZapIcon },
  { label: "Emails", href: "/leads", icon: MailIcon },
  { label: "Inbox", href: "/inbox", icon: InboxIcon },
  { label: "Analytics", href: "/overview", icon: ChartIcon },
  { label: "DM Logs", href: "/logs", icon: ListIcon },
  { label: "Settings", href: "/settings", icon: SettingsIcon },
  { label: "Diagnostics", href: "/diagnostics", icon: ActivityIcon },
];

/** The phone tab bar shows these; everything else lives under "More". */
export const MOBILE_PRIMARY = ["/dashboard", "/campaigns", "/leads"];

export function isActivePath(pathname: string, href: string): boolean {
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** Title for the top bar, including nested routes. */
export function pageTitle(pathname: string): string {
  if (pathname === "/campaigns/new" || pathname === "/automations/new") {
    return "New campaign";
  }
  if (pathname === "/campaigns/import") return "Import campaigns";
  if (/^\/campaigns\/[^/]+\/edit$/.test(pathname)) return "Edit campaign";
  if (/^\/campaigns\/[^/]+$/.test(pathname)) return "Campaign";
  const item = NAV_ITEMS.find((i) => isActivePath(pathname, i.href));
  if (pathname.startsWith("/automations")) return "Campaigns";
  return item?.label ?? "OpenReply";
}

/** Where the top bar's back button goes on nested pages, if anywhere. */
export function backHref(pathname: string): string | null {
  if (/^\/campaigns\/[^/]+\/edit$/.test(pathname)) {
    return pathname.replace(/\/edit$/, "");
  }
  if (/^\/campaigns\/.+/.test(pathname)) return "/campaigns";
  return null;
}
