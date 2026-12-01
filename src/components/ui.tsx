import type { ComponentProps, ReactNode } from "react";
import { PASS_STATUS_LABELS } from "@/lib/passes";
import type { PassStatus } from "@/lib/types";
import { Icon } from "./icon";

// Plain document navigation lets the service worker serve each screen's cached HTML.
export function AppLink(props: ComponentProps<"a"> & { href: string }) {
  return <a {...props} />;
}

export function PageHeader({
  title,
  description,
  action,
  back,
}: {
  title: string;
  description: string;
  action?: ReactNode;
  back?: ReactNode;
}) {
  return (
    <header className="page-heading">
      <div>
        {back}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      {action && <div className="page-action">{action}</div>}
    </header>
  );
}

export function NewPassLink() {
  return (
    <AppLink className="button primary" href="/passes/new">
      <Icon name="plus" />
      新規発行
    </AppLink>
  );
}

export function StatusBadge({ status }: { status: PassStatus }) {
  return (
    <span className={`badge ${status}`}>
      <span className="status-dot" />
      {PASS_STATUS_LABELS[status]}
    </span>
  );
}

export function EmptyState({ title, description }: { title: string; description?: string }) {
  return (
    <div className="empty">
      <Icon name="check" />
      <strong>{title}</strong>
      {description && <p>{description}</p>}
    </div>
  );
}

export function Feedback({
  message,
  tone = "error",
}: {
  message: string;
  tone?: "error" | "success";
}) {
  return (
    <div className={`feedback ${tone}`} role={tone === "error" ? "alert" : "status"}>
      <Icon name={tone === "error" ? "alert" : "check"} />
      <span>{message}</span>
    </div>
  );
}

export function Loading() {
  return (
    <div className="panel loading" role="status">
      発行記録を読み込んでいます…
    </div>
  );
}
