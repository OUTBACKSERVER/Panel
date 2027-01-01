import { cn } from "@/lib/utils";
import type { HealthStatus, ServerStatus, TicketStatus, TicketPriority } from "@/generated/prisma/client";

const healthStyles: Record<HealthStatus, string> = {
  OPERATIONAL: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  DEGRADED: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  MAJOR_OUTAGE: "bg-red-500/15 text-red-600 dark:text-red-400",
  MAINTENANCE: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  OFFLINE: "bg-slate-500/15 text-slate-500",
};

const healthLabels: Record<HealthStatus, string> = {
  OPERATIONAL: "Operational",
  DEGRADED: "Degraded",
  MAJOR_OUTAGE: "Major outage",
  MAINTENANCE: "Maintenance",
  OFFLINE: "Offline",
};

export function HealthBadge({ status }: { status: HealthStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium", healthStyles[status])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {healthLabels[status]}
    </span>
  );
}

const serverStyles: Record<ServerStatus, string> = {
  ONLINE: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  OFFLINE: "bg-slate-500/15 text-slate-500",
  PROVISIONING: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  STARTING: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  STOPPING: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  CRASHED: "bg-red-500/15 text-red-600 dark:text-red-400",
  SUSPENDED: "bg-zinc-500/15 text-zinc-400",
};

export function ServerStatusBadge({ status }: { status: ServerStatus }) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-medium capitalize", serverStyles[status])}>
      <span className="h-1.5 w-1.5 rounded-full bg-current" />
      {status.toLowerCase()}
    </span>
  );
}

const ticketStatusStyles: Record<TicketStatus, string> = {
  OPEN: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  IN_PROGRESS: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  WAITING_CUSTOMER: "bg-zinc-500/15 text-zinc-400",
  CLOSED: "bg-slate-500/15 text-slate-500",
};

export function TicketStatusBadge({ status }: { status: TicketStatus }) {
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium", ticketStatusStyles[status])}>
      {status.replace(/_/g, " ").toLowerCase()}
    </span>
  );
}

const priorityStyles: Record<TicketPriority, string> = {
  LOW: "bg-slate-500/15 text-slate-500",
  NORMAL: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  HIGH: "bg-amber-500/15 text-amber-600 dark:text-amber-400",
  URGENT: "bg-red-500/15 text-red-600 dark:text-red-400",
};

export function PriorityBadge({ priority }: { priority: TicketPriority }) {
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium", priorityStyles[priority])}>
      {priority.toLowerCase()}
    </span>
  );
}

export const TICKET_CATEGORIES = [
  { value: "general", label: "General Support" },
  { value: "billing", label: "Billing Question" },
  { value: "refund", label: "Refund Request" },
  { value: "technical", label: "Technical Issue" },
  { value: "account", label: "Account Issue" },
  { value: "abuse", label: "Abuse Report" },
  { value: "other", label: "Other" },
] as const;

export type TicketCategory = (typeof TICKET_CATEGORIES)[number]["value"];

export const ticketCategoryLabel = (c: string) =>
  TICKET_CATEGORIES.find((t) => t.value === c)?.label ?? c;

const categoryStyles: Record<string, string> = {
  general: "bg-slate-500/15 text-slate-500",
  billing: "bg-emerald-500/15 text-emerald-600 dark:text-emerald-400",
  refund: "bg-violet-500/15 text-violet-600 dark:text-violet-400",
  technical: "bg-blue-500/15 text-blue-600 dark:text-blue-400",
  account: "bg-cyan-500/15 text-cyan-600 dark:text-cyan-400",
  abuse: "bg-red-500/15 text-red-600 dark:text-red-400",
  other: "bg-zinc-500/15 text-zinc-500",
};

export function CategoryBadge({ category }: { category: string }) {
  return (
    <span className={cn("inline-flex rounded-full px-2.5 py-0.5 text-xs font-medium", categoryStyles[category] ?? categoryStyles.other)}>
      {ticketCategoryLabel(category)}
    </span>
  );
}
