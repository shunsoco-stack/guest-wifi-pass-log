import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { AppShell } from "@/components/app-shell";
import ServiceWorkerRegistration from "@/components/service-worker-registration";
import "./globals.css";
import "./workspace.css";
import "./screens.css";

export const metadata: Metadata = {
  title: { default: "来客Wi-Fiパスの発行記録", template: "%s | 来客Wi-Fiパスの発行記録" },
  description: "来客・業者への一時Wi-Fiパスの発行と回収を記録する、緑町オフィスのデモです。",
  icons: { icon: "/app-icon.svg" },
};

export const viewport: Viewport = { themeColor: "#f5f6f2" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="ja">
      <body>
        <AppShell>{children}</AppShell>
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
