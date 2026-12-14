"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/lib/supabase/client";
import "./chrome.css";

type Nodes = { main: HTMLElement | null; header: HTMLElement | null };
const none: Nodes = { main: null, header: null };

export default function Chrome() {
  const [nodes, setNodes] = useState<Nodes>(none);
  const [name, setName] = useState("");
  const [menu, setMenu] = useState(false);

  useEffect(() => {
    const find = () => {
      const header = document.querySelector<HTMLElement>("main > header:has(> img)");
      const main = header?.parentElement ?? null;
      const next = {
        main, header,
      };
      setNodes(old => (old.main === next.main && old.header === next.header && old.tabs === next.tabs && old.nav === next.nav ? old : next));
    };
    find();
    const watch = new MutationObserver(find);
    watch.observe(document.body, { childList: true, subtree: true });
    fetch("/api/profile", { cache: "no-store" }).then(r => r.json()).then(d => setName(d.profile?.username || "")).catch(() => {});
    return () => watch.disconnect();
  }, []);

  const { main, header } = nodes;
  const click = (selector: string) => main?.querySelector<HTMLElement>(selector)?.click();
  const chats = () => { setMenu(false); click(":scope > nav > button:first-of-type"); };
  const profile = () => { setMenu(false); click(":scope > nav > button:nth-of-type(2)"); };
  const search = () => {
    chats();
    setTimeout(() => {
      const box = document.querySelector<HTMLInputElement>("main > input");
      box?.classList.add("show");
      box?.focus();
    }, 50);
  };
  const filter = (index: number) => { chats(); setTimeout(() => click(`:scope > input + div > button:nth-of-type(${index})`), 50); };

  return (
    <>
      {header && createPortal(
        <>
          <button className="x-me" onClick={profile} aria-label="Profile">{name.slice(0, 1).toUpperCase()}</button>
          <button className="x-top" onClick={search} aria-label="Search">⌕</button>
          <button className="x-top x-dots" onClick={() => setMenu(!menu)} aria-label="Menu">⋮</button>
          {menu && (
            <div className="x-menu">
              <button onClick={search}>New chat</button>
              <button onClick={() => filter(2)}>Unread chats</button>
              <button onClick={() => filter(1)}>All chats</button>
              <button onClick={profile}>Profile and security</button>
              <button onClick={async () => { await createClient().auth.signOut(); window.location.href = "/"; }}>Sign out</button>
            </div>
          )}
        </>, header)}
    </>
  );
}
