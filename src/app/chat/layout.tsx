import Chrome from "./chrome";
import Me from "./me";
import Groups from "./groups";

export default function ChatLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <>
      {children}
      <Chrome />
      <Me />
      <Groups />
    </>
  );
}
