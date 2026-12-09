"use client";
import { Suspense, useState } from "react";
import { post, errorText } from "@/lib/api";
import { Notice } from "@/components/ui";

function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [needCode, setNeedCode] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const res = await post<{ twoStepRequired?: boolean }>("/auth/login", { email, password, ...(needCode ? { code } : {}) });
      if (res?.twoStepRequired) { setNeedCode(true); setBusy(false); return; }
      const next = new URLSearchParams(window.location.search).get("next");
      window.location.href = next && next.startsWith("/") && !next.startsWith("//") ? next : "/";
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  }

  return (
    <div className="login">
      <form className="card" onSubmit={submit} autoComplete="on">
        <div className="logo"><img src="/favicon.svg" alt="" />Samvaad <b>HMS</b></div>
        <h1>Root admin</h1>
        <p className="sub">Samvaad HMS platform control</p>
        <Notice error={error} />
        <div className="field"><label htmlFor="email">Email</label><input id="email" type="email" autoComplete="username" required value={email} onChange={(e) => setEmail(e.target.value)} disabled={needCode} /></div>
        <div className="field"><label htmlFor="pw">Password</label><input id="pw" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} disabled={needCode} /></div>
        {needCode && (
          <div className="field"><label htmlFor="code">Authenticator code</label><input id="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required autoFocus value={code} onChange={(e) => setCode(e.target.value)} placeholder="6-digit code" /></div>
        )}
        <button className="primary" style={{ width: "100%" }} disabled={busy}>{busy ? "Signing in…" : needCode ? "Verify and sign in" : "Sign in"}</button>
      </form>
    </div>
  );
}

export default function LoginPage() {
  return <Suspense><LoginForm /></Suspense>;
}
