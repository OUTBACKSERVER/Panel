"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  LayoutDashboard,
  Server,
  Activity,
  LifeBuoy,
  User,
  ShieldCheck,
  LogOut,
  Menu,
  X,
  Users,
  Container,
  MapPin,
  Settings,
  Puzzle,
  Megaphone,
  Wrench,
  CreditCard,
  ShoppingBag,
  Eye,
  Store,
  HardDrive,
  Cpu,
  BookOpen,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { logout } from "@/lib/actions/auth";

interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
  external?: boolean;
}

const STATUS_URL = process.env.NEXT_PUBLIC_STATUS_URL ?? "";
const WEBSITE_URL = process.env.NEXT_PUBLIC_WEBSITE_URL ?? "";

const customerNav: NavItem[] = [
  { href: "/dashboard", label: "Dashboard", icon: LayoutDashboard },
  { href: "/servers", label: "My Servers", icon: Server },
  { href: "/vps", label: "My VPS", icon: HardDrive },
  { href: "/dedicated", label: "Dedicated Servers", icon: Cpu },
  { href: STATUS_URL || "/status", label: "Status", icon: Activity, external: Boolean(STATUS_URL) },
  { href: WEBSITE_URL ? `${WEBSITE_URL}/docs` : "/docs", label: "Docs", icon: BookOpen, external: Boolean(WEBSITE_URL) },
  { href: "/support", label: "Support", icon: LifeBuoy },
  { href: "/plugins", label: "Marketplace", icon: Store },
  { href: "/billing", label: "Billing", icon: CreditCard },
  { href: "/profile", label: "Profile", icon: User },
];

const adminNav: NavItem[] = [
  { href: "/admin", label: "Home", icon: ShieldCheck },
  { href: "/admin/users", label: "Users / Roles", icon: Users },
  { href: "/admin/servers", label: "Servers", icon: Container },
  { href: "/admin/nodes", label: "Nodes", icon: MapPin },
  { href: "/admin/vps-nodes", label: "VPS Nodes", icon: HardDrive },
  { href: "/admin/dedicated-nodes", label: "Dedicated Nodes", icon: Cpu },
  { href: "/admin/support", label: "Support", icon: LifeBuoy },
  { href: "/admin/announcements", label: "Announcements", icon: Megaphone },
  { href: "/admin/incidents", label: "Incidents", icon: Wrench },
  { href: "/admin/billing", label: "Billing", icon: CreditCard },
  { href: "/admin/orders", label: "Orders", icon: ShoppingBag },
  { href: "/admin/settings", label: "Settings", icon: Settings },
  { href: "/admin/plugins", label: "Plugins", icon: Puzzle },
  { href: WEBSITE_URL ? `${WEBSITE_URL}/docs` : "/docs", label: "Docs", icon: BookOpen, external: Boolean(WEBSITE_URL) },
];

export function Sidebar({ isAdmin, username, pluginNav = [], panelName = "OutbackServers" }: { isAdmin: boolean; username: string; pluginNav?: { label: string; href: string; plugin: string }[]; panelName?: string }) {
  const pathname = usePathname();
  const [open, setOpen] = useState(false);

  const inAdmin = pathname.startsWith("/admin");
  const nav = inAdmin ? adminNav : customerNav;

  const content = (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center border-b border-border px-5">
        <Link href="/dashboard" className="text-[15px] font-semibold tracking-tight">
          {panelName}
          <span className="ml-2 rounded border border-border px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wider text-muted">Panel</span>
        </Link>
      </div>

      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-3">
        {nav.map((item) => {
          const active =
            item.href === "/admin" || item.href === "/dashboard"
              ? pathname === item.href
              : pathname.startsWith(item.href);
          const cls = cn(
            "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
            active
              ? "bg-accent font-medium text-accent-foreground"
              : "text-muted hover:bg-accent/50 hover:text-foreground",
          );
          if (item.external) {
            return (
              <a key={item.href} href={item.href} target="_blank" rel="noopener noreferrer" onClick={() => setOpen(false)} className={cls}>
                <item.icon className="h-4 w-4 shrink-0" />
                {item.label}
              </a>
            );
          }
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={() => setOpen(false)}
              className={cls}
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {item.label}
            </Link>
          );
        })}
      </nav>

      {pluginNav.length > 0 && (
        <div className="border-t border-border px-3 py-3">
          <div className="px-3 pb-1.5 text-[10px] font-medium uppercase tracking-wider text-muted">Plugins</div>
          <div className="space-y-0.5">
            {pluginNav.map((item) => {
              const active = pathname.startsWith(item.href);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setOpen(false)}
                  className={cn(
                    "flex items-center gap-3 rounded-md px-3 py-2 text-sm transition-colors",
                    active
                      ? "bg-accent font-medium text-accent-foreground"
                      : "text-muted hover:bg-accent/50 hover:text-foreground",
                  )}
                >
                  <Puzzle className="h-4 w-4 shrink-0" />
                  {item.label}
                </Link>
              );
            })}
          </div>
        </div>
      )}

      {isAdmin && (
        <div className="border-t border-border p-3">
          <Link
            href={inAdmin ? "/dashboard" : "/admin"}
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm font-medium text-accent transition-colors hover:bg-accent/20"
          >
            <Eye className="h-4 w-4" />
            {inAdmin ? "View customer panel" : "Back to admin"}
          </Link>
        </div>
      )}

      <div className="flex items-center justify-center gap-3 border-t border-border px-3 py-2 text-[11px] text-muted">
        <Link href="/terms" onClick={() => setOpen(false)} className="hover:text-foreground hover:underline">Terms</Link>
        <span>·</span>
        <Link href="/privacy" onClick={() => setOpen(false)} className="hover:text-foreground hover:underline">Privacy</Link>
        <span>·</span>
        <Link href="/refund" onClick={() => setOpen(false)} className="hover:text-foreground hover:underline">Refunds</Link>
      </div>

      <div className="border-t border-border p-3">
        <div className="truncate px-2 pb-2 text-xs text-muted">{username}</div>
        <form action={logout}>
          <button
            type="submit"
            className="flex w-full items-center gap-3 rounded-md px-3 py-2 text-sm text-muted transition-colors hover:bg-accent/50 hover:text-foreground"
          >
            <LogOut className="h-4 w-4" />
            Sign out
          </button>
        </form>
      </div>
    </div>
  );

  return (
    <>
      <button
        className="fixed top-3 left-3 z-50 rounded-lg border border-border bg-card p-2 md:hidden"
        onClick={() => setOpen((v) => !v)}
        aria-label="Toggle navigation"
      >
        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
      </button>

      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 border-r border-border bg-card">
        {content}
      </aside>

      {open && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-black/50" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-64 bg-card border-r border-border">
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
