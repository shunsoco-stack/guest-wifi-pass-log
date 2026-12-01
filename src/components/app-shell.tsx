"use client";

import type { ReactNode } from "react";
import { jstDate, jstTime } from "@/lib/dates";
import { Icon, type IconName } from "./icon";
import { AppLink, Feedback } from "./ui";
import { useWorkspace } from "./use-workspace";

const nav: { href: string; label: string; short: string; icon: IconName }[] = [
  { href: "/", label: "ダッシュボード", short: "ホーム", icon: "home" },
  { href: "/passes", label: "発行履歴", short: "発行履歴", icon: "history" },
  { href: "/networks", label: "ネットワーク", short: "接続先", icon: "wifi" },
  { href: "/backup", label: "バックアップ", short: "バックアップ", icon: "archive" },
  { href: "/about", label: "このデモについて", short: "このデモ", icon: "info" },
];

function matches(path: string, href: string) {
  return path === href || (href !== "/" && path.startsWith(href + "/"));
}

function Navigation({ path }: { path: string }) {
  return (
    <nav className="navigation" aria-label="メインナビゲーション">
      {nav.map(({ href, label, short, icon }) => (
        <AppLink
          key={href}
          href={href}
          className="nav-link"
          aria-current={matches(path, href) ? "page" : undefined}
        >
          <Icon name={icon} />
          <span className="nav-full">{label}</span>
          <span className="nav-short">{short}</span>
        </AppLink>
      ))}
    </nav>
  );
}

const weekdays = new Intl.DateTimeFormat("ja-JP", { weekday: "long", timeZone: "Asia/Tokyo" });

export function AppShell({ children }: { children: ReactNode }) {
  const { now, error } = useWorkspace();
  const path = now === null ? "" : window.location.pathname;
  const location = nav.find(({ href }) => matches(path, href))?.label;
  return (
    <>
      <a className="skip-link" href="#main">
        本文へ移動
      </a>
      <aside className="sidebar">
        <AppLink className="brand" href="/">
          <span className="brand-symbol">
            <Icon name="wifi" size={25} />
          </span>
          <span>
            <strong>来客Wi-Fi</strong>
            <small>パスの発行記録</small>
          </span>
        </AppLink>
        <Navigation path={path} />
        <div className="office">
          <span className="office-mark">
            <Icon name="building" size={18} />
          </span>
          <div>
            <strong>（架空）緑町オフィス</strong>
            <small>デモ用の架空データです</small>
          </div>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <span className="top-brand">
            <Icon name="wifi" size={19} />
            来客Wi-Fi
          </span>
          <div className="breadcrumb">
            <span>発行台帳</span>
            {location && (
              <>
                <Icon name="chevron" size={13} />
                <strong>{location}</strong>
              </>
            )}
          </div>
          {now !== null && (
            <div className="current-date">
              <Icon name="calendar" size={17} />
              <time dateTime={new Date(now).toISOString()}>
                {jstDate(now)} <span className="weekday">{weekdays.format(now)}</span>{" "}
                {jstTime(now)}
              </time>
              <span className="zone">JST</span>
            </div>
          )}
        </header>
        <main id="main" className="content" tabIndex={-1}>
          {error && (
            <div className="storage-feedback">
              <Feedback message={error} />
              <AppLink href="/backup">バックアップ画面へ</AppLink>
            </div>
          )}
          {children}
          <footer className="mobile-office">（架空）緑町オフィス · デモ用の架空データです</footer>
        </main>
      </div>
    </>
  );
}
