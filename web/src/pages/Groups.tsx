import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { listKeys, setGroupWeeklyLimit } from "../api/keys";
import type { KeyPublic, WeeklyLimitBulkResponse } from "../types";
import { MobileFormHeader, MobileTabBar } from "./KeyList";
import { useT } from "../i18n";

function errorMessage(e: unknown, fallback: string): string {
  const err = e as { response?: { data?: { error?: { message?: string } } }; message?: string };
  return err.response?.data?.error?.message ?? err.message ?? fallback;
}

export default function Groups() {
  const t = useT();
  const [keys, setKeys] = useState<KeyPublic[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [group, setGroup] = useState("");
  const [weeklyLimit, setWeeklyLimit] = useState("400");
  const [whitelist, setWhitelist] = useState<string[]>([]);
  const [result, setResult] = useState<WeeklyLimitBulkResponse | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    setError("");
    try {
      setKeys(await listKeys());
    } catch (e) {
      setError(errorMessage(e, t("groups.loadFailed")));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const groups = useMemo(() => {
    const counts = new Map<string, number>();
    for (const key of keys) {
      const name = (key.key_group ?? "").trim();
      if (!name) continue;
      counts.set(name, (counts.get(name) ?? 0) + 1);
    }
    return [...counts.entries()].sort((a, b) => a[0].localeCompare(b[0]));
  }, [keys]);

  useEffect(() => {
    if (group && !groups.some(([name]) => name === group)) {
      setGroup("");
      setWhitelist([]);
    }
  }, [groups, group]);

  const groupKeys = useMemo(
    () => keys.filter((key) => (key.key_group ?? "").trim() === group),
    [keys, group],
  );

  const toggleWhitelist = (id: string) => {
    setWhitelist((prev) => (
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    ));
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setResult(null);
    const amount = Number(weeklyLimit);
    if (!group || weeklyLimit.trim() === "" || !Number.isFinite(amount) || amount < 0) {
      setError(t("groups.invalidInput"));
      return;
    }
    setBusy(true);
    try {
      const r = await setGroupWeeklyLimit({
        key_group: group,
        weekly_limit_usd: amount,
        whitelist,
      });
      setResult(r);
      await load();
    } catch (e) {
      setError(errorMessage(e, t("groups.updateFailed")));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="map-page">
      <div className="fp-head mobile-hidden" style={{ margin: "0 0 16px" }}>
        <h1>{t("groups.title")}</h1>
        <div className="fp-actions">
          <button className="btn sm" onClick={load}>{t("groups.refresh")}</button>
        </div>
      </div>
      <MobileFormHeader title={t("groups.title")} backTo="/keys" />
      <p className="muted">{t("groups.description")}</p>
      {error && <div className="error">{error}</div>}
      {loading ? (
        <div className="muted">{t("groups.loading")}</div>
      ) : groups.length === 0 ? (
        <div className="card muted">
          {t("groups.empty")} <Link to="/keys/new">{t("groups.newKey")}</Link>
        </div>
      ) : (
        <form className="card" onSubmit={submit}>
          <div className="form-row">
            <label>{t("groups.groupLabel")}</label>
            <select
              className="input"
              value={group}
              onChange={(e) => {
                setGroup(e.target.value);
                setWhitelist([]);
              }}
            >
              <option value="">{t("groups.selectGroup")}</option>
              {groups.map(([name, count]) => (
                <option key={name} value={name}>
                  {name} ({count})
                </option>
              ))}
            </select>
          </div>
          <div className="form-row">
            <label>{t("groups.weeklyLimitLabel")}</label>
            <input
              className="input"
              type="number"
              min={0}
              step="0.0001"
              value={weeklyLimit}
              onChange={(e) => setWeeklyLimit(e.target.value)}
            />
          </div>
          <div className="form-row">
            <label>{t("groups.whitelistLabel")}</label>
            <p className="muted kf-hint">{t("groups.whitelistHint")}</p>
            {groupKeys.length === 0 ? (
              <div className="muted">{t("groups.selectGroup")}</div>
            ) : (
              <div className="kf-alias-chips">
                {groupKeys.map((key) => {
                  const on = whitelist.includes(key.id);
                  return (
                    <button
                      key={key.id}
                      type="button"
                      className={"kf-alias-chip" + (on ? " selected" : "")}
                      aria-pressed={on}
                      onClick={() => toggleWhitelist(key.id)}
                    >
                      {key.name || key.id}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={!group || busy}>
              {busy ? t("groups.submitting") : t("groups.submit")}
            </button>
          </div>
        </form>
      )}
      {result && (
        <div className="card" style={{ marginTop: 16 }}>
          <div className="section-label mobile-hidden">{t("groups.result")}</div>
          <p>
            {t("groups.updatedKeys")}: {result.updated_count}
            {result.updated.length > 0 ? ` (${result.updated.join(", ")})` : ""}
          </p>
          <p>
            {t("groups.skippedKeys")}: {result.skipped_count}
            {result.skipped.length > 0 ? ` (${result.skipped.join(", ")})` : ""}
          </p>
        </div>
      )}
      <MobileTabBar active="groups" />
    </div>
  );
}
