"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Camera, LogOut, Monitor, Moon, Sun } from "lucide-react";
import { useTheme } from "next-themes";
import { useRef } from "react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/states";
import { useWorkspace } from "@/components/workspace/actions";
import { Avatar, useLogout } from "@/components/workspace/shell";
import { errorText, request, sessionKey } from "@/lib/api";
import type { User } from "@/lib/types";
import { dateLabel } from "@/lib/utils";

const profileForm = z.object({ name: z.string().trim().min(2, "Enter your full name").max(100) });
const passwordForm = z.object({
  currentPassword: z.string().min(1, "Enter your current password"),
  password: z.string().min(8, "Enter at least 8 characters").refine((value) => new TextEncoder().encode(value).length <= 72, "Use at most 72 bytes"),
  confirmPassword: z.string(),
}).refine((value) => value.password === value.confirmPassword, { path: ["confirmPassword"], message: "Passwords do not match" });
const themes = [
  { id: "light", label: "Light", icon: Sun },
  { id: "dark", label: "Dark", icon: Moon },
  { id: "system", label: "System", icon: Monitor },
];

export function Settings() {
  const { user } = useWorkspace();
  const { theme, setTheme } = useTheme();
  const cache = useQueryClient();
  const logout = useLogout();
  const avatarInput = useRef<HTMLInputElement>(null);
  const profile = useForm<z.infer<typeof profileForm>>({ resolver: zodResolver(profileForm), defaultValues: { name: user.name } });
  const password = useForm<z.infer<typeof passwordForm>>({ resolver: zodResolver(passwordForm) });
  const avatar = useMutation({
    mutationFn: async (image: File) => {
      const data = new FormData();
      data.set("image", image);
      return request<User>("/profile/image", { method: "PUT", data });
    },
    onSuccess: ({ data }) => {
      cache.setQueryData(sessionKey, data);
      toast.success("Profile image updated");
    },
    onError: (error) => toast.error(errorText(error)),
  });

  const saveProfile = profile.handleSubmit(async (value) => {
    try {
      const { data } = await request<User>("/profile", { method: "PUT", data: value });
      cache.setQueryData(sessionKey, data);
      profile.reset({ name: data.name });
      toast.success("Profile updated");
    } catch (error) { profile.setError("root", { message: errorText(error) }); }
  });

  const savePassword = password.handleSubmit(async (value) => {
    try {
      const { data } = await request<User>("/auth/change-password", { method: "PUT", data: value });
      cache.setQueryData(sessionKey, data);
      password.reset({ currentPassword: "", password: "", confirmPassword: "" });
      toast.success("Password changed");
    } catch (error) { password.setError("root", { message: errorText(error) }); }
  });

  return <>
    <div className="page-heading"><div><h1>Settings</h1><p>Manage your profile, password, and appearance.</p></div></div>
    <div className="settings-grid">
      <section className="panel padded-panel">
        <div className="section-heading"><h2>Profile</h2></div>
        <div className="profile-avatar-row">
          <Avatar large user={user} version={cache.getQueryState(sessionKey)?.dataUpdatedAt} />
          <div><input type="file" hidden ref={avatarInput} accept="image/jpeg,image/png,image/webp,image/gif" onChange={(event) => {
            const choice = event.target.files?.[0];
            if (choice) {
              if (choice.size > 2 * 1024 * 1024) toast.error("Choose an image up to 2 MB.");
              else avatar.mutate(choice);
            }
            event.target.value = "";
          }} /><Button size="sm" variant="outline" disabled={avatar.isPending} onClick={() => avatarInput.current?.click()}>{avatar.isPending ? <Spinner /> : <Camera size={16} />} Change image</Button><small>JPEG, PNG, WebP or GIF up to 2 MB.</small></div>
        </div>
        <form className="settings-form" onSubmit={saveProfile} noValidate>
          <label>Full name<input autoComplete="name" maxLength={100} {...profile.register("name")} />{profile.formState.errors.name && <em>{profile.formState.errors.name.message}</em>}</label>
          <label>Email address<input value={user.email} readOnly /></label>
          <p className="muted">Account created {dateLabel(user.createdAt)}</p>
          {profile.formState.errors.root && <div className="form-error" role="alert">{profile.formState.errors.root.message}</div>}
          <Button type="submit" disabled={profile.formState.isSubmitting || !profile.formState.isDirty}>{profile.formState.isSubmitting && <Spinner />} Save profile</Button>
        </form>
      </section>
      <section className="panel padded-panel">
        <div className="section-heading"><h2>Change password</h2></div>
        <form className="settings-form" onSubmit={savePassword} noValidate>
          <label>Current password<input type="password" autoComplete="current-password" {...password.register("currentPassword")} />{password.formState.errors.currentPassword && <em>{password.formState.errors.currentPassword.message}</em>}</label>
          <label>New password<input type="password" autoComplete="new-password" placeholder="At least 8 characters" {...password.register("password")} />{password.formState.errors.password && <em>{password.formState.errors.password.message}</em>}</label>
          <label>Confirm new password<input type="password" autoComplete="new-password" {...password.register("confirmPassword")} />{password.formState.errors.confirmPassword && <em>{password.formState.errors.confirmPassword.message}</em>}</label>
          {password.formState.errors.root && <div className="form-error" role="alert">{password.formState.errors.root.message}</div>}
          <Button type="submit" disabled={password.formState.isSubmitting}>{password.formState.isSubmitting && <Spinner />} Update password</Button>
        </form>
      </section>
      <section className="panel padded-panel">
        <div className="section-heading"><h2>Appearance</h2></div>
        <div className="theme-options" role="group" aria-label="Theme">
          {themes.map(({ id, label, icon: Icon }) => <Button key={id} variant="outline" aria-pressed={theme === id} onClick={() => setTheme(id)}><Icon size={17} />{label}</Button>)}
        </div>
      </section>
      <section className="panel padded-panel">
        <div className="section-heading"><h2>Session</h2></div>
        <Button variant="outline" onClick={() => logout.mutate()} disabled={logout.isPending}>{logout.isPending ? <Spinner /> : <LogOut size={17} />} Sign out</Button>
      </section>
    </div>
  </>;
}
