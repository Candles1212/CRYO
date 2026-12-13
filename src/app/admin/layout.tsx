export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return <>{children}<a href="/admin/keys" className="small-action" style={{ position: "fixed", right: 12, bottom: 12, zIndex: 50 }}>🔑 Member keys</a></>;
}
