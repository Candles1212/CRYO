import type { Metadata, Viewport } from "next";
import "./globals.css";
import "./cryo-design.css";
import "./cryo-mockup.css";

export const metadata: Metadata = {
  title: "CRYO — Connect privately",
  description: "Simple, secure conversations and communities.",
  applicationName: "CRYO",
  manifest: "/manifest.webmanifest",
  icons: {
    icon: [{ url: "/favicon.svg", type: "image/svg+xml" }],
    shortcut: "/favicon.svg",
    apple: [{ url: "/favicon.svg", type: "image/svg+xml" }],
  },
  openGraph: { title: "CRYO", description: "Connect privately.", siteName: "CRYO", type: "website" },
  twitter: { card: "summary", title: "CRYO", description: "Connect privately." },
};

export const viewport: Viewport = {
  themeColor: "#08265f",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (<html lang="en"><body>{children}</body></html>);
}
