import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CRYO — Connect privately",
  description: "Simple, secure conversations and communities.",
  applicationName: "CRYO",
  icons: { icon: "/favicon.svg" },
};

export const viewport: Viewport = {
  themeColor: "#080d18",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body>
        {children}
        <a href="/chat" style={{ position: "fixed", right: 14, bottom: 14, padding: "10px 16px", borderRadius: 24, background: "#168bff", color: "#fff", textDecoration: "none", zIndex: 5 }}>💬 New chat</a>
      </body>
    </html>
  );
}
