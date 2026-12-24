"use client";

import { useEffect, useState, type FormEvent } from "react";
import { callApi, getAdminSession } from "@/lib/apiClient";
import { toErrorMessage } from "@/lib/letters";

/** 관리자 로그인 상태 확인 · 로그인 · 로그아웃. 키는 입력 후 바로 지우고 어디에도 저장하지 않는다. */
export default function AdminLoginPanel() {
  const [status, setStatus] = useState<"loading" | "in" | "out">("loading");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;
    getAdminSession().then((admin) => alive && setStatus(admin ? "in" : "out"));
    return () => {
      alive = false;
    };
  }, []);

  async function login(e: FormEvent) {
    e.preventDefault();
    if (!key.trim() || busy) return;
    setBusy(true);
    setMessage("");
    try {
      await callApi("/api/admin/login", { key: key.trim() });
      setStatus("in");
    } catch (err) {
      setMessage(toErrorMessage(err));
    } finally {
      setKey("");
      setBusy(false);
    }
  }

  async function logout() {
    setBusy(true);
    setMessage("");
    try {
      await callApi("/api/admin/logout", {});
      setStatus("out");
    } catch (err) {
      setMessage(toErrorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  if (status === "loading") return <p className="text-sm text-text-soft">확인하는 중...</p>;

  if (status === "in") {
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-text">관리자로 로그인되어 있어요. (12시간 유지)</p>
        <button
          type="button"
          onClick={logout}
          disabled={busy}
          className="self-start border border-text-soft/40 px-6 py-2 text-sm text-text transition-colors hover:border-pink hover:text-pink disabled:opacity-40"
        >
          로그아웃
        </button>
        {message && <p className="text-xs text-pink">{message}</p>}
      </div>
    );
  }

  return (
    <form onSubmit={login} className="flex flex-col gap-4">
      <label htmlFor="admin-key" className="text-xs tracking-[0.2em] text-text-soft">
        관리자 키
      </label>
      <input
        id="admin-key"
        type="password"
        autoComplete="current-password"
        value={key}
        onChange={(e) => setKey(e.target.value)}
        maxLength={256}
        className="border border-white/15 bg-bg-soft px-4 py-3 text-text outline-none transition-colors focus:border-pink"
      />
      <button
        type="submit"
        disabled={busy || !key.trim()}
        className="self-start border border-text-soft/40 px-6 py-2 text-sm text-text transition-colors hover:border-pink hover:text-pink disabled:opacity-40"
      >
        {busy ? "확인하는 중..." : "로그인"}
      </button>
      {message && <p className="text-xs text-pink">{message}</p>}
    </form>
  );
}
