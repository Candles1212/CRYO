"use client";
import { useCallback, useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";
import NotificationSettings from "@/components/notification-settings";

type Mode = "login" | "signup" | "reset";
type Profile = { authUserId: string; username: string; email: string; role: "admin" | "member"; suspended?: boolean };
type Member = { authUserId: string; username: string; email?: string; role?: string; displayName?: string; suspended?: boolean };
type Conversation = { authUserId: string; username: string; displayName?: string; lastMessage: string; lastMessageAt: string; lastSenderId: string };
type Message = { id: string; senderId: string; text: string; createdAt: string };

export default function Home() {
  const [mode,setMode]=useState<Mode>("login");
  const [email,setEmail]=useState("");
  const [password,setPassword]=useState("");
  const [username,setUsername]=useState("");
  const [busy,setBusy]=useState(false);
  const [notice,setNotice]=useState("");
  const [error,setError]=useState("");
  const [profile,setProfile]=useState<Profile|null>(null);
  const [authReady,setAuthReady]=useState(false);
  const [query,setQuery]=useState("");
  const [results,setResults]=useState<Member[]>([]);
  const [active,setActive]=useState<Member|null>(null);
  const [messages,setMessages]=useState<Message[]>([]);
  const [draft,setDraft]=useState("");
  const [members,setMembers]=useState<Member[]>([]);
  const [conversations,setConversations]=useState<Conversation[]>([]);
  const [searching,setSearching]=useState(false);
  const [tab,setTab]=useState<"chats"|"admin">("chats");

  const loadProfile=useCallback(async()=>{
    const r=await fetch("/api/profile",{cache:"no-store"});
    const d=await r.json();
    if(!r.ok) throw new Error(d.error||"Could not load profile.");
    setProfile(d.profile);
  },[]);

  useEffect(()=>{
    const supabase=createClient();
    supabase.auth.getUser().then(({data})=>{
      if(data.user) loadProfile().catch(e=>setError(e.message));
      setAuthReady(true);
    });
    const {data:listener}=supabase.auth.onAuthStateChange((_event,session)=>{
      if(session?.user) loadProfile().catch(e=>setError(e.message));
      else {setProfile(null);setActive(null);setMessages([]);}
    });
    return ()=>listener.subscription.unsubscribe();
  },[loadProfile]);

  async function submit(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();setBusy(true);setError("");setNotice("");
    try{
      const supabase=createClient();
      if(mode==="signup"){
        const clean=username.trim().toLowerCase();
        if(!/^[a-z0-9_]{3,20}$/.test(clean)) throw new Error("Username must be 3–20 characters: letters, numbers or underscore.");
        const {data,error}=await supabase.auth.signUp({email,password,options:{data:{username:clean},emailRedirectTo:`${window.location.origin}/auth/callback?next=/`}});
        if(error) throw error;
        if(data.session){
          const r=await fetch("/api/profile",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({username:clean})});
          const d=await r.json();if(!r.ok) throw new Error(d.error||"Could not create profile.");
          await loadProfile();setNotice("Account created. Welcome to CRYO.");
        }else{setNotice("Verify your email, then sign in. Your username is saved with your account.");setMode("login");}
      }else if(mode==="reset"){
        const {error}=await supabase.auth.resetPasswordForEmail(email,{redirectTo:`${window.location.origin}/auth/callback?next=/`});
        if(error) throw error;setNotice("If this account exists, a reset link has been sent.");
      }else{
        const {error}=await supabase.auth.signInWithPassword({email,password});if(error) throw error;
        await loadProfile();setNotice("Signed in successfully.");
      }
    }catch(e){setError(e instanceof Error?e.message:"Something went wrong.");}
    finally{setBusy(false);}
  }

  async function signOut(){
    await createClient().auth.signOut();setProfile(null);setActive(null);setMessages([]);setNotice("Signed out.");
  }

  const loadConversations=useCallback(async()=>{
    const r=await fetch("/api/conversations",{cache:"no-store"});const d=await r.json();
    if(!r.ok)throw new Error(d.error||"Could not load conversations.");
    setConversations(d.conversations||[]);
  },[]);

  async function searchUsers(value:string){
    setQuery(value);
    if(value.trim().length<2){setResults([]);return;}
    setSearching(true);
    try{const r=await fetch("/api/users/search?q="+encodeURIComponent(value),{cache:"no-store"});const d=await r.json();if(r.ok)setResults(d.users||[]);else setError(d.error||"Could not search members.");}
    catch{setError("Could not search members.");}
    finally{setSearching(false);}
  }

  async function openChat(member:Member){
    setActive(member);setResults([]);setQuery("");setTab("chats");
    try{const r=await fetch("/api/messages?with="+encodeURIComponent(member.authUserId),{cache:"no-store"});const d=await r.json();if(!r.ok)throw new Error(d.error);setMessages(d.messages||[]);}
    catch(e){setError(e instanceof Error?e.message:"Could not load chat.");}
  }

  async function refreshMessages(){
    if(!active)return;
    const r=await fetch("/api/messages?with="+encodeURIComponent(active.authUserId),{cache:"no-store"});
    const d=await r.json();if(r.ok)setMessages(d.messages||[]);
  }

  async function sendMessage(e:React.FormEvent<HTMLFormElement>){
    e.preventDefault();if(!active||!draft.trim())return;
    const text=draft.trim();setDraft("");setError("");
    try{
      const r=await fetch("/api/messages",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({recipientId:active.authUserId,text})});
      const d=await r.json();if(!r.ok)throw new Error(d.error||"Message failed.");
      await refreshMessages();
      await loadConversations();
    }catch(e){setDraft(text);setError(e instanceof Error?e.message:"Message failed.");}
  }

  async function loadMembers(){
    const r=await fetch("/api/admin/users",{cache:"no-store"});const d=await r.json();
    if(!r.ok)throw new Error(d.error||"Admin access required.");setMembers(d.users||[]);
  }

  async function toggleMember(member:Member){
    const r=await fetch("/api/admin/users",{method:"PATCH",headers:{"Content-Type":"application/json"},body:JSON.stringify({userId:member.authUserId,suspended:!member.suspended})});
    const d=await r.json();if(!r.ok){setError(d.error||"Could not update member.");return;}
    await loadMembers();
  }

  useEffect(()=>{if(tab==="admin"&&profile?.role==="admin")loadMembers().catch(e=>setError(e.message));},[tab,profile]);
  useEffect(()=>{if(profile)loadConversations().catch(e=>setError(e.message));},[profile,loadConversations]);
  useEffect(()=>{if(!active)return;const id=window.setInterval(()=>refreshMessages().catch(()=>{}),5000);return()=>window.clearInterval(id);},[active]);

  if(!authReady)return <main className="auth-wrap"><div className="auth-card">Loading CRYO…</div></main>;

  const isAdmin = Boolean(profile && (profile.role === "admin" || profile.email?.trim().toLowerCase() === "ahmedcottage@gmail.com"));

  if(profile)return(
    <main className="dashboard">
      <aside className="sidebar">
        <div className="side-brand"><img src="/favicon.svg" alt="CRYO"/>CRYO</div>
        <button className={tab==="chats"?"nav-item active":"nav-item"} onClick={()=>setTab("chats")}>✉ Chats</button>
        {isAdmin&&<button className={tab==="admin"?"nav-item active":"nav-item"} onClick={()=>setTab("admin")}>⚙ Admin control</button>}
        <div className="side-bottom">Messaging only · CRYO</div>
      </aside>
      <section className="main">
        <header className="topbar"><div><h1>{tab==="admin"?"Admin control":"Messages"}</h1><p className="sub" style={{margin:"6px 0 0"}}>@{profile.username} · {profile.role}</p></div><div className="top-actions"><NotificationSettings/><button className="switch" onClick={signOut}>Sign out</button></div></header>
        {tab==="admin"&&isAdmin?(
          <section className="admin-panel"><h2>Member management</h2><p className="sub">Only ahmedcottage@gmail.com has administrator access. All other accounts are members.</p><button className="small-action" onClick={()=>loadMembers().catch(e=>setError(e.message))}>Refresh members</button>
            <div className="member-list">{members.map(m=><div className="member-row" key={m.authUserId}><div><strong>@{m.username}</strong><small>{m.email} · {m.role}</small></div>{m.email?.toLowerCase()==="ahmedcottage@gmail.com"?<span className="role-tag">ADMIN</span>:<button className={m.suspended?"small-action":"danger-action"} onClick={()=>toggleMember(m)}>{m.suspended?"Restore member":"Suspend"}</button>}</div>)}</div>
          </section>
        ):(
          <div className="messenger">
            <aside className="chat-list"><div className="inbox-title"><div><h2>Messages</h2><p className="hint">Your private conversations</p></div><span className="inbox-count">{conversations.length}</span></div><div className="member-finder"><label htmlFor="member-search">Find people</label><div className="finder-wrap"><span>⌕</span><input id="member-search" className="search-input" value={query} onChange={e=>searchUsers(e.target.value)} placeholder="Search by username…"/></div>{query.trim().length>=2&&<div className="search-results">{searching?<p className="hint">Searching members…</p>:results.length?results.map(m=><button className="search-result" key={m.authUserId} onClick={()=>openChat(m)}><span className="avatar">{(m.username||"?").slice(0,1).toUpperCase()}</span><span><strong>@{m.username}</strong><small>Member · Start chat</small></span></button>):<p className="hint">No members found. Try another username.</p>}</div>}</div><div className="conversation-heading">RECENT CHATS</div><div className="conversation-list">{conversations.length?conversations.map(chat=><button className={active?.authUserId===chat.authUserId?"conversation-item selected":"conversation-item"} key={chat.authUserId} onClick={()=>openChat({authUserId:chat.authUserId,username:chat.username})}><span className="avatar">{(chat.username||"?").slice(0,1).toUpperCase()}</span><span className="conversation-copy"><strong>@{chat.username}</strong><small>{chat.lastSenderId===profile.authUserId?"You: ":""}{chat.lastMessage}</small></span><time>{new Date(chat.lastMessageAt).toLocaleDateString()}</time></button>):<div className="inbox-empty">No chats yet.<br/>Find a member above to start one.</div>}</div></aside>
            <section className="chat-window">{active? <><header className="chat-header"><div><strong>@{active.username}</strong><small>Private chat</small></div><button className="small-action" onClick={()=>refreshMessages()}>Refresh</button></header><div className="message-feed">{messages.length?messages.map(m=><div key={m.id} className={m.senderId===profile.authUserId?"bubble mine":"bubble"}><p>{m.text}</p><small>{new Date(m.createdAt).toLocaleString()}</small></div>):<div className="empty">No messages yet. Say hello!</div>}</div><form className="composer" onSubmit={sendMessage}><input value={draft} onChange={e=>setDraft(e.target.value)} placeholder="Write a message…" maxLength={4000}/><button className="primary" disabled={!draft.trim()}>Send</button></form></>:<div className="empty chat-empty">Choose a member by username to start messaging.</div>}</section>
          </div>
        )}
        {notice&&<p className="message">{notice}</p>}{error&&<p className="message error">{error}</p>}
      </section>
    </main>
  );

  const title=mode==="signup"?"Create your account":mode==="reset"?"Reset password":"Welcome back";
  return <main className="auth-wrap"><section className="brand-side"><div><img className="brand-logo" src="/favicon.svg" alt="CRYO logo"/><div className="brand-word">CRYO</div><div className="brand-tag">Connect. Communicate. Stay Private.</div></div><p className="brand-note">A simpler place for your conversations.</p></section><section className="auth-side"><div className="auth-card"><h1>{title}</h1><p className="sub">{mode==="signup"?"Create your member account.":"Sign in to your CRYO account."}</p><form onSubmit={submit}>{mode==="signup"&&<div className="field"><label>Username</label><input value={username} onChange={e=>setUsername(e.target.value)} placeholder="e.g. ahmad_01" minLength={3} maxLength={20} required/></div>}<div className="field"><label>Email address</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} placeholder="you@example.com" required/></div>{mode!=="reset"&&<div className="field"><label>Password</label><input type="password" value={password} onChange={e=>setPassword(e.target.value)} minLength={8} placeholder="At least 8 characters" required/></div>}<button className="primary" disabled={busy}>{busy?"Please wait…":mode==="signup"?"Create account":mode==="reset"?"Send reset link":"Sign in"}</button></form>{notice&&<p className="message">{notice}</p>}{error&&<p className="message error">{error}</p>}{mode==="login"&&<button className="switch" onClick={()=>{setMode("reset");setError("");setNotice("");}}>Forgot password?</button>}<button className="switch" onClick={()=>{setMode(mode==="login"?"signup":"login");setError("");setNotice("");}}>{mode==="login"?"New to CRYO? Create account":"Back to sign in"}</button></div></section></main>;
}
