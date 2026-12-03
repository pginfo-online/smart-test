"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Archive, Clock3, Files, HardDrive, LayoutDashboard, LogOut, Menu as MenuIcon, Settings, Star, Trash2, Upload, X } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Menu, MenuItem, MenuSeparator } from "@/components/ui/menu";
import { ErrorState, Loading } from "@/components/ui/states";
import { assetUrl, errorText, request, sessionExpiredEvent, sessionKey, statusOf } from "@/lib/api";
import { categories, type StorageOverview, type User } from "@/lib/types";
import { bytes, categoryMeta, cn, initials } from "@/lib/utils";
import { WorkspaceContext, type Action } from "./actions";
import { WorkspaceDialog } from "./dialogs";
import { SearchBar } from "./search-bar";

const workspaceLinks = [
  { href: "/dashboard", label: "Overview", icon: LayoutDashboard },
  { href: "/files", label: "All files", icon: Files },
  { href: "/recent", label: "Recent", icon: Clock3 },
  { href: "/favorites", label: "Favorites", icon: Star },
];
const manageLinks = [
  { href: "/storage", label: "Storage", icon: HardDrive },
  { href: "/trash", label: "Trash", icon: Trash2 },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function useStorage(largest = false) {
  return useQuery({
    queryKey: ["workspace", largest ? "storage" : "overview"],
    queryFn: async ({ signal }) => (await request<StorageOverview>(largest ? "/storage" : "/dashboard/overview", { signal })).data,
  });
}

export function Avatar({ user, large = false, version }: { user: User; large?: boolean; version?: number }) {
  return <span className={cn("avatar", large && "avatar-large")}>
    {user.profileImage ? (
      // eslint-disable-next-line @next/next/no-img-element
      <img src={assetUrl(user.profileImage) + (version ? `?v=${version}` : "")} alt="" />
    ) : initials(user.name)}
  </span>;
}

export function useLogout() {
  const cache = useQueryClient();
  const router = useRouter();
  return useMutation({
    mutationFn: () => request("/auth/logout", { method: "POST" }),
    onSuccess: () => {
      cache.clear();
      router.replace("/login");
      router.refresh();
    },
    onError: (error) => toast.error(errorText(error)),
  });
}

function Navigation({ pathname, close }: { pathname: string; close: () => void }) {
  const usage = useStorage();
  const groups = [
    { title: "Workspace", links: workspaceLinks },
    { title: "Categories", links: categories.map((category) => ({ href: `/categories/${category}`, ...categoryMeta[category] })) },
    { title: "Manage", links: manageLinks },
  ];
  return <>
    <div className="nav-groups">
      {groups.map((group) => <div className="nav-group" key={group.title}>
        <h2>{group.title}</h2>
        {group.links.map(({ href, icon: Icon, label }) => {
          const active = pathname === href || pathname.startsWith(href + "/");
          return <Link href={href} key={href} className={cn("nav-link", active && "nav-active")} aria-current={active ? "page" : undefined} onClick={close}><Icon size={18} strokeWidth={1.8} />{label}</Link>;
        })}
      </div>)}
    </div>
    {usage.data && <Link className="nav-storage" href="/storage" onClick={close}>
      <span><Archive size={16} /> Storage</span>
      <progress max={usage.data.storageLimit} value={usage.data.storageUsed} aria-label="Storage used" />
      <small>{bytes(usage.data.storageUsed)} of {bytes(usage.data.storageLimit)} used</small>
    </Link>}
  </>;
}

export function WorkspaceShell({ children }: { children: ReactNode }) {
  const router = useRouter();
  const pathname = usePathname();
  const [action, open] = useState<Action | null>(null);
  const [nav, setNav] = useState(false);
  const logout = useLogout();
  const cache = useQueryClient();
  const session = useQuery({ queryKey: sessionKey, queryFn: async ({ signal }) => (await request<User>("/auth/me", { signal })).data, staleTime: 25_000 });
  const denied = session.isError && statusOf(session.error) === 401;

  useEffect(() => {
    function checkSession() { void cache.refetchQueries({ queryKey: sessionKey, exact: true }, { cancelRefetch: false }); }
    window.addEventListener(sessionExpiredEvent, checkSession);
    return () => window.removeEventListener(sessionExpiredEvent, checkSession);
  }, [cache]);

  useEffect(() => {
    if (denied) router.replace(`/login?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
  }, [denied, router]);

  useEffect(() => {
    if (!nav) return;
    function escape(event: KeyboardEvent) { if (event.key === "Escape") setNav(false); }
    document.addEventListener("keydown", escape);
    return () => document.removeEventListener("keydown", escape);
  }, [nav]);

  if (session.isPending || denied) return <div className="startup"><Brand /><Loading lines={3} /></div>;
  if (session.isError || !session.data) return <div className="startup"><Brand /><ErrorState message={errorText(session.error)} retry={() => session.refetch()} /></div>;
  const user = session.data;
  const folderId = pathname.match(/^\/files\/([a-f\d]{24})$/i)?.[1];

  return (
    <WorkspaceContext.Provider value={{ user, open }}>
      <div className="workspace-layout">
        {nav && <button className="mobile-scrim" aria-label="Dismiss navigation overlay" onClick={() => setNav(false)} />}
        <aside id="workspace-navigation" className={cn("sidebar", nav && "sidebar-open")} aria-label="Main navigation">
          <div className="sidebar-brand"><Brand href="/dashboard" /><Button size="icon" variant="ghost" className="mobile-only" aria-label="Close navigation" onClick={() => setNav(false)}><X size={18} /></Button></div>
          <Button className="sidebar-upload" onClick={() => { open({ kind: "upload", folderId }); setNav(false); }}><Upload size={18} /> Upload files</Button>
          <Navigation pathname={pathname} close={() => setNav(false)} />
        </aside>
        <div className="workspace-main">
          <header className="workspace-header">
            <Button size="icon" variant="outline" className="mobile-only" aria-label="Open navigation" aria-expanded={nav} aria-controls="workspace-navigation" onClick={() => setNav(true)}><MenuIcon size={18} /></Button>
            <SearchBar />
            <Menu trigger={<Button variant="ghost" className="account-trigger" aria-label="Account menu"><Avatar user={user} version={session.dataUpdatedAt} /><span><strong>{user.name}</strong><small>My workspace</small></span></Button>}>
              <MenuItem asChild><Link href="/settings"><Settings size={16} /> Account settings</Link></MenuItem>
              <MenuSeparator />
              <MenuItem onSelect={() => logout.mutate()} disabled={logout.isPending}><LogOut size={16} /> Sign out</MenuItem>
            </Menu>
          </header>
          <main className="workspace-content" id="main-content">{children}</main>
        </div>
      </div>
      {action && <WorkspaceDialog action={action} close={() => open(null)} />}
    </WorkspaceContext.Provider>
  );
}
