import { useCallback, useEffect, useState } from "react";
import type { AliasUsageEntry, KeyUsageResponse, UsageWindow } from "../types";
import { useT } from "../i18n";

// Downstream key holders must never need the CPA management secret. The key is
// kept in sessionStorage only (cleared when the tab closes), and is sent only
// to the plugin's own resource endpoint.
const SESSION_KEY = "cpa-key-policy-self-key";
type Window = "daily" | "weekly";

function fmtUsd(n: number): string {
  return "$" + (Number.isFinite(n) ? n.toFixed(2) : "0.00");
}

function fmtInt(n: number): string {
  if (!n || n <= 0) return "0";
  return Math.round(n).toLocaleString("en-US");
}

function hitRate(w: UsageWindow): string {
  const cr = w.cache_read_tokens ?? 0;
  const inp = w.input_tokens ?? 0;
  const denom = cr + inp;
  if (denom <= 0) return "—";
  return Math.round((cr / denom) * 100) + "%";
}

export default function SelfUsage() {
  const t = useT();
  const [secret, setSecret] = useState<string>(() => sessionStorage.getItem(SESSION_KEY) ?? "");
  const [draft, setDraft] = useState(secret);
  const [data, setData] = useState<KeyUsageResponse | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [win, setWin] = useState<Window>("daily");

  const load = useCallback(
    async (value: string) => {
      const trimmed = value.trim();
      if (!trimmed) return;
      setBusy(true);
      setError("");
      try {
        const resp = await fetch("self-usage", {
          headers: { Authorization: "Bearer " + trimmed },
        });
        if (!resp.ok) {
          if (resp.status === 401) throw new Error(t("selfUsage.invalid"));
          throw new Error(t("selfUsage.loadFailed"));
        }
        const body = (await resp.json()) as KeyUsageResponse;
        setData(body);
        sessionStorage.setItem(SESSION_KEY, trimmed);
        setSecret(trimmed);
      } catch (e) {
        setError((e as Error).message || t("selfUsage.loadFailed"));
        sessionStorage.removeItem(SESSION_KEY);
        setSecret("");
        setData(null);
      } finally {
        setBusy(false);
      }
    },
    [t],
  );

  useEffect(() => {
    if (secret) void load(secret);
  }, [secret, load]);

  if (!secret) {
    return (
      <div className="app">
        <div className="card" style={{ maxWidth: 520, margin: "40px auto", padding: 24 }}>
          <h2>{t("selfUsage.title")}</h2>
          <p className="muted">{t("selfUsage.hint")}</p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void load(draft);
            }}
          >
            <div className="form-row">
              <label>{t("selfUsage.keyLabel")}</label>
              <input
                className="input"
                type="password"
                autoComplete="off"
                value={draft}
                placeholder={t("selfUsage.placeholder")}
                onChange={(e) => setDraft(e.target.value)}
              />
            </div>
            {error && <div className="error">{error}</div>}
            <div style={{ marginTop: 12 }}>
              <button className="btn primary" type="submit" disabled={busy || !draft.trim()}>
                {busy ? t("keyUsage.loading") : t("selfUsage.load")}
              </button>
            </div>
          </form>
        </div>
      </div>
    );
  }

  const aliases: AliasUsageEntry[] = data?.aliases ?? [];
  const summary = data?.usage;
  const used = win === "daily" ? (summary?.daily_usd ?? 0) : (summary?.weekly_usd ?? 0);
  const limit = win === "daily" ? (data?.daily_limit_usd ?? 0) : (data?.weekly_limit_usd ?? 0);
  const calls = win === "daily" ? (summary?.daily_call_count ?? 0) : (summary?.weekly_call_count ?? 0);
  const pct = limit > 0 ? Math.min(100, (used / limit) * 100) : 0;
  const logout = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setSecret("");
    setDraft("");
    setData(null);
    setError("");
  };

  return (
    <div className="app">
      <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 12 }}>
        <h2 style={{ margin: 0 }}>{t("selfUsage.title")}</h2>
        <span className="muted">{data ? `${data.key_name} · ${data.key_id}` : ""}</span>
        <span style={{ flex: 1 }} />
        <button className="btn sm" onClick={() => void load(secret)} disabled={busy}>
          {t("selfUsage.refresh")}
        </button>
        <button className="btn sm" onClick={logout}>
          {t("selfUsage.logout")}
        </button>
      </div>
      {error && <div className="error">{error}</div>}
      <div className="card" style={{ padding: 16, marginBottom: 12 }}>
        <div style={{ display: "flex", gap: 8, marginBottom: 12 }}>
          <button className={"btn sm" + (win === "daily" ? " primary" : "")} onClick={() => setWin("daily")}>
            {t("keyUsage.tabDaily")}
          </button>
          <button className={"btn sm" + (win === "weekly" ? " primary" : "")} onClick={() => setWin("weekly")}>
            {t("keyUsage.tabWeekly")}
          </button>
        </div>
        <div className="uhd-tiles">
          <div className="uhd-tile">
            <span className="uhd-tk">{t("selfUsage.used")}</span>
            <span className="uhd-tv">{fmtUsd(used)}</span>
          </div>
          <div className="uhd-tile">
            <span className="uhd-tk">{t("selfUsage.limit")}</span>
            <span className="uhd-tv">{limit > 0 ? fmtUsd(limit) : t("selfUsage.unlimited")}</span>
          </div>
          <div className="uhd-tile">
            <span className="uhd-tk">{t("selfUsage.remaining")}</span>
            <span className="uhd-tv">{limit > 0 ? fmtUsd(Math.max(0, limit - used)) : t("selfUsage.unlimited")}</span>
          </div>
          <div className="uhd-tile">
            <span className="uhd-tk">{t("keyUsage.colCalls")}</span>
            <span className="uhd-tv">{fmtInt(calls)}</span>
          </div>
        </div>
        {limit > 0 && (
          <>
            <div className={"uhd-bar" + (used >= limit ? " over" : "")}>
              <span style={{ width: pct + "%" }} />
            </div>
            <div className="uhd-barcap">
              <span>{fmtUsd(used)} / {fmtUsd(limit)}</span>
              <span>{Math.round(pct)}%</span>
            </div>
          </>
        )}
      </div>
      <div className="card table-wrap">
        {aliases.length === 0 && <div className="muted keyusage-empty">{t("keyUsage.noAlias")}</div>}
        <table>
          <thead>
            <tr>
              <th>{t("keyUsage.colAlias")}</th>
              <th>{t("keyUsage.colBillingMode")}</th>
              <th>{t("keyUsage.colProvider")}</th>
              <th className="num">{t("keyUsage.colUsd")}</th>
              <th className="num">{t("keyUsage.colCalls")}</th>
              <th className="num">{t("keyUsage.colInput")}</th>
              <th className="num">{t("keyUsage.colOutput")}</th>
              <th className="num">{t("keyUsage.colCache")}</th>
              <th className="num">{t("keyUsage.colHitRate")}</th>
            </tr>
          </thead>
          <tbody>
            {aliases.map((a) => {
              const w = win === "daily" ? a.daily : a.weekly;
              return (
                <tr key={a.alias}>
                  <td>{a.alias}</td>
                  <td>{t(a.billing_mode === "per_call" ? "keyUsage.billingPerCall" : "keyUsage.billingTokens")}</td>
                  <td>{a.provider ?? "—"}</td>
                  <td className="num">{fmtUsd(w.total_usd ?? 0)}</td>
                  <td className="num">{fmtInt(w.call_count ?? 0)}</td>
                  <td className="num">{fmtInt(w.input_tokens ?? 0)}</td>
                  <td className="num">{fmtInt(w.output_tokens ?? 0)}</td>
                  <td className="num">{fmtInt(w.cache_read_tokens ?? 0)}</td>
                  <td className="num">{hitRate(w)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
