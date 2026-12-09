"use client";
import { useState } from "react";
import { get, post, errorText } from "@/lib/api";
import type { Admin } from "@/lib/types";
import { Notice, useLoad } from "@/components/ui";

export default function SecurityPage() {
  const { data: me, reload } = useLoad(() => get<Admin>("/auth/me"));
  const [msg, setMsg] = useState<{ err?: string; ok?: string }>({});
  const run = async (fn: () => Promise<unknown>, ok: string) => { setMsg({}); try { const r = await fn(); setMsg({ ok }); reload(); return r; } catch (e) { setMsg({ err: errorText(e) }); return null; } };

  const [pw, setPw] = useState({ current: "", next: "" });
  const [setup, setSetup] = useState<{ secret: string; otpauthUri: string; setupToken: string } | null>(null);
  const [code, setCode] = useState("");
  const [offPw, setOffPw] = useState("");

  return (
    <>
      <h1>Security</h1>
      <p className="sub">{me ? `${me.name} · ${me.email}${me.lastLoginAt ? ` · last sign-in ${me.lastLoginAt}` : ""}` : ""}</p>
      <Notice error={msg.err} ok={msg.ok} />
      <div className="grid g2">
        <section className="card">
          <h2>Two-step sign-in</h2>
          {me?.twoStep ? (
            <>
              <p>On. Signing in asks for a code from your authenticator app.</p>
              <form onSubmit={async (e) => { e.preventDefault(); await run(() => post("/auth/two-step", { action: "disable", password: offPw, code }), "Two-step sign-in turned off."); setOffPw(""); setCode(""); }}>
                <div className="field"><label htmlFor="op">Password</label><input id="op" type="password" autoComplete="current-password" required value={offPw} onChange={(e) => setOffPw(e.target.value)} /></div>
                <div className="field"><label htmlFor="oc">Current code</label><input id="oc" inputMode="numeric" maxLength={6} required value={code} onChange={(e) => setCode(e.target.value)} /></div>
                <button className="danger">Turn off</button>
              </form>
            </>
          ) : setup ? (
            <>
              <p>Add this key to your authenticator app (Google Authenticator, Microsoft Authenticator, 1Password…), then enter the 6-digit code it shows.</p>
              <code className="secret">{setup.secret}</code>
              <p className="muted small">Or open <a href={setup.otpauthUri}>the setup link</a> on a device with the app.</p>
              <form onSubmit={async (e) => { e.preventDefault(); if (await run(() => post("/auth/two-step", { action: "confirm", setupToken: setup.setupToken, code }), "Two-step sign-in is on. Other sessions were signed out.")) { setSetup(null); setCode(""); } }}>
                <div className="field"><label htmlFor="sc">Code</label><input id="sc" inputMode="numeric" maxLength={6} required autoFocus value={code} onChange={(e) => setCode(e.target.value)} /></div>
                <div className="row" style={{ justifyContent: "flex-start" }}><button className="primary">Turn on</button><button type="button" onClick={() => setSetup(null)}>Cancel</button></div>
              </form>
            </>
          ) : (
            <><p>Off. Turn it on so a stolen password alone cannot open this panel.</p><button className="primary" onClick={async () => { const r = await run(() => post<{ secret: string; otpauthUri: string; setupToken: string }>("/auth/two-step", { action: "begin" }), "Scan the key below."); if (r) setSetup(r as never); }}>Set up two-step sign-in</button></>
          )}
        </section>
        <section className="card">
          <h2>Password</h2>
          <form onSubmit={async (e) => { e.preventDefault(); await run(() => post("/auth/password", pw), "Password changed. Other sessions were signed out."); setPw({ current: "", next: "" }); }}>
            <div className="field"><label htmlFor="cp">Current password</label><input id="cp" type="password" autoComplete="current-password" required value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></div>
            <div className="field"><label htmlFor="np">New password (12+ characters, upper and lower case, a digit)</label><input id="np" type="password" autoComplete="new-password" required minLength={12} value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></div>
            <button className="primary">Change password</button>
          </form>
          <hr style={{ border: 0, borderTop: "1px solid var(--line)", margin: "16px 0" }} />
          <button onClick={async () => { await post("/auth/sign-out-all"); window.location.href = "/login"; }}>Sign out everywhere</button>
        </section>
      </div>
    </>
  );
}
