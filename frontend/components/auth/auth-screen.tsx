"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { FileText, Folder, Image as ImageIcon, Layers3, Eye, EyeOff } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Brand } from "@/components/brand";
import { Button } from "@/components/ui/button";
import { Spinner } from "@/components/ui/states";
import { errorText, request, sessionKey } from "@/lib/api";
import type { User } from "@/lib/types";

const fields = z.object({
  name: z.string().optional(),
  email: z.email("Enter a valid email address"),
  password: z.string().min(1, "Enter your password"),
  confirmPassword: z.string().optional(),
});
const registration = fields.superRefine((value, context) => {
  if ((value.name?.trim().length ?? 0) < 2) context.addIssue({ code: "custom", path: ["name"], message: "Enter your full name" });
  if (value.password.length < 8 || new TextEncoder().encode(value.password).length > 72) context.addIssue({ code: "custom", path: ["password"], message: "Use at least 8 characters and no more than 72 bytes" });
  if (value.confirmPassword !== value.password) context.addIssue({ code: "custom", path: ["confirmPassword"], message: "Passwords do not match" });
});

function destination() {
  const next = new URLSearchParams(window.location.search).get("next");
  return next && /^\/(?:dashboard|files|categories|favorites|recent|trash|storage|search|settings)(?:[/?]|$)/.test(next) ? next : "/dashboard";
}

export function AuthScreen({ create = false }: { create?: boolean }) {
  const router = useRouter();
  const cache = useQueryClient();
  const [visible, setVisible] = useState(false);
  const session = useQuery({ queryKey: sessionKey, queryFn: async () => (await request<User>("/auth/me")).data, retry: false });
  const form = useForm<z.infer<typeof fields>>({ resolver: zodResolver(create ? registration : fields) });

  useEffect(() => {
    if (session.data) router.replace(destination());
  }, [router, session.data]);

  async function submit(value: z.infer<typeof fields>) {
    try {
      const result = await request<User>(`/auth/${create ? "register" : "login"}`, { method: "POST", data: value });
      cache.removeQueries({ queryKey: ["workspace"] });
      cache.setQueryData(sessionKey, result.data);
      router.replace(destination());
      router.refresh();
    } catch (error) {
      form.setError("root", { message: errorText(error) });
    }
  }

  return (
    <main className="auth-layout">
      <section className="auth-form-side">
        <Brand href="/login" />
        {session.data ? <div className="auth-form"><Spinner /> Opening your workspace…</div> : (
          <div className="auth-form">
            <span className="auth-symbol"><Layers3 size={23} /></span>
            <h1>{create ? "Create your account" : "Welcome back"}</h1>
            <p>{create ? "Set up your private file workspace." : "Sign in to manage your files and folders."}</p>
            <form onSubmit={form.handleSubmit(submit)} noValidate>
              {create && <label>Full name<input autoComplete="name" placeholder="Your full name" maxLength={100} {...form.register("name")} />{form.formState.errors.name && <em>{form.formState.errors.name.message}</em>}</label>}
              <label>Email address<input type="email" autoComplete="email" placeholder="you@example.com" {...form.register("email")} />{form.formState.errors.email && <em>{form.formState.errors.email.message}</em>}</label>
              <div className="password-group"><label htmlFor="auth-password">Password</label>
                <span className="password-field">
                  <input id="auth-password" type={visible ? "text" : "password"} placeholder={create ? "At least 8 characters" : "Enter your password"} autoComplete={create ? "new-password" : "current-password"} {...form.register("password")} />
                  <button type="button" aria-label={visible ? "Hide password" : "Show password"} onClick={() => setVisible(!visible)}>{visible ? <EyeOff size={18} /> : <Eye size={18} />}</button>
                </span>
                {form.formState.errors.password && <em>{form.formState.errors.password.message}</em>}
              </div>
              {create && <label>Confirm password<input type={visible ? "text" : "password"} autoComplete="new-password" placeholder="Re-enter your password" {...form.register("confirmPassword")} />{form.formState.errors.confirmPassword && <em>{form.formState.errors.confirmPassword.message}</em>}</label>}
              {form.formState.errors.root && <div role="alert" className="form-error">{form.formState.errors.root.message}</div>}
              <Button type="submit" size="lg" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting && <Spinner />}{create ? "Create account" : "Sign in"}</Button>
            </form>
            <p className="auth-switch">{create ? "Already have an account?" : "New to Smart File?"} <Link href={create ? "/login" : "/register"}>{create ? "Sign in" : "Create an account"}</Link></p>
          </div>
        )}
        <footer>Smart File Management & Organizer</footer>
      </section>
      <aside className="auth-art" aria-label="About Smart File">
        <div className="art-grid" aria-hidden="true">
          <div className="art-orbit art-orbit-a" /><div className="art-orbit art-orbit-b" />
          <div className="art-card art-card-doc"><FileText size={53} strokeWidth={1.35} /></div>
          <div className="art-card art-card-image"><ImageIcon size={50} strokeWidth={1.35} /></div>
          <div className="art-card art-card-folder"><Folder size={99} strokeWidth={1.1} /></div>
        </div>
        <div className="auth-art-copy"><h2>Find what you need,<br />when you need it.</h2><p>Store files, organize them into folders, and keep favorites close at hand.</p></div>
      </aside>
    </main>
  );
}
