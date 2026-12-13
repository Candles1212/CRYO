import KeyReset from "@/components/key-reset";

export default function ChatLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<KeyReset /></>;
}
