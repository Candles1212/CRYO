import Chrome from "./chrome";
import Me from "./me";

export default function ChatLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <Chrome />
      <Me />
    </>
  );
}
