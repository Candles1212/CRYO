import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./cryo-design.css";
import "./cryo-polish.css";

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
      <body>{children}</body>
    </html>
  );
}
