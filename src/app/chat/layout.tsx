import Chrome from "./chrome";

export default function ChatLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <Chrome />
    </>
  );
}
