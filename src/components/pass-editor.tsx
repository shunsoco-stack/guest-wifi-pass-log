"use client";

import { useState, type FormEvent } from "react";
import { jstInputValue, parseJstInput } from "@/lib/dates";
import { issuePass, updatePass } from "@/lib/passes";
import { editStoredPass, updateStorage } from "@/lib/storage";
import type { Network, Pass, PassDetails } from "@/lib/types";
import { Icon } from "./icon";
import { AppLink, EmptyState, Feedback, Loading, PageHeader } from "./ui";
import { transact, useWorkspace } from "./use-workspace";

type FormFields = PassDetails & { startNow: boolean };

function PassForm({
  pass,
  networks,
  now,
}: {
  pass: Pass | null;
  networks: Network[];
  now: number;
}) {
  const [fields, setFields] = useState<FormFields>(() => ({
    recipient: pass?.recipient ?? "",
    kind: pass?.kind ?? "visitor",
    owner: pass?.owner ?? "",
    purpose: pass?.purpose ?? "",
    networkId: pass?.networkId ?? networks.find((network) => !network.disabled)?.id ?? "",
    password: pass?.password ?? "",
    issuedAt: jstInputValue(pass?.issuedAt ?? now),
    expiresAt: jstInputValue(pass?.expiresAt ?? now + 4 * 60 * 60 * 1000),
    startNow: false,
  }));
  const [showPassword, setShowPassword] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const started = Boolean(pass?.startedAt);
  const available = networks.some((network) => !network.disabled);
  const selectedNetwork = networks.find((network) => network.id === fields.networkId);
  const changedSsid = pass && !started && selectedNetwork && selectedNetwork.ssid !== pass.ssid;

  function update<K extends keyof FormFields>(key: K, value: FormFields[K]) {
    setFields((previous) => ({ ...previous, [key]: value }));
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError("");
    const issuedAt = started && pass ? pass.issuedAt : parseJstInput(fields.issuedAt);
    const expiresAt =
      pass && fields.expiresAt === jstInputValue(pass.expiresAt)
        ? pass.expiresAt
        : parseJstInput(fields.expiresAt);
    if (!issuedAt || !expiresAt) {
      setError("発行日時と有効期限を、日本時間の年月日と時刻で指定してください。");
      return;
    }
    const { startNow, ...details } = fields;
    const input: PassDetails = {
      ...details,
      issuedAt: pass && fields.issuedAt === jstInputValue(pass.issuedAt) ? pass.issuedAt : issuedAt,
      expiresAt,
    };
    setBusy(true);
    const id = pass?.id ?? crypto.randomUUID();
    const result = await transact((storage, currentTime) =>
      pass
        ? editStoredPass(storage, pass, (data) => updatePass(data, id, input, currentTime))
        : updateStorage(storage, (data) =>
            issuePass(data, { ...input, id, startNow }, currentTime),
          ),
    );
    if (result.ok) {
      const destination = new URL("/passes", window.location.origin);
      destination.searchParams.set("record", id);
      window.location.assign(destination.href);
      return;
    }
    setBusy(false);
    setError(result.error);
  }

  return (
    <form className="panel editor-panel" noValidate onSubmit={submit}>
      <div className="section-top">
        <div className="card-heading">
          <span className="icon-well">
            <Icon name="history" />
          </span>
          <div>
            <h2>発行情報</h2>
            <p>日時は日本時間（JST）で入力します。</p>
          </div>
        </div>
      </div>
      <div className="editor-body">
        {!available && !pass && (
          <Feedback message="発行できるネットワークがありません。ネットワーク画面で利用可能な接続先を追加してください。" />
        )}
        {changedSsid && (
          <p className="field-note">
            保存すると接続先が「{selectedNetwork.ssid}
            」に変わります。仮のパスワードも確認してください。
          </p>
        )}
        <div className="form-grid">
          <label>
            渡し先（仮名）
            <input
              required
              maxLength={80}
              value={fields.recipient}
              onChange={(event) => update("recipient", event.target.value)}
              placeholder="例・点検担当"
            />
          </label>
          <label>
            種別
            <select
              value={fields.kind}
              onChange={(event) => update("kind", event.target.value as PassDetails["kind"])}
            >
              <option value="visitor">来客</option>
              <option value="vendor">業者</option>
            </select>
          </label>
          <label>
            担当者（仮名）
            <input
              required
              maxLength={80}
              value={fields.owner}
              onChange={(event) => update("owner", event.target.value)}
              placeholder="例・総務担当"
            />
          </label>
          <label>
            目的
            <input
              required
              maxLength={200}
              value={fields.purpose}
              onChange={(event) => update("purpose", event.target.value)}
              placeholder="例・会議資料の確認"
            />
          </label>
          <label>
            接続先（SSID）
            <select
              required
              value={fields.networkId}
              onChange={(event) => update("networkId", event.target.value)}
              disabled={started}
            >
              <option value="" disabled>
                接続先を選択
              </option>
              {pass && !networks.some((network) => network.id === fields.networkId) && (
                <option value={pass.networkId}>{pass.ssid}（削除済み）</option>
              )}
              {networks.map((network) => (
                <option
                  key={network.id}
                  value={network.id}
                  disabled={network.disabled && network.id !== pass?.networkId}
                >
                  {network.ssid}
                  {network.disabled ? "（利用停止中）" : ""}
                </option>
              ))}
            </select>
          </label>
          <div className="field">
            <label htmlFor="pass-password">仮のパスワード</label>
            <div className="password-field">
              <input
                id="pass-password"
                required
                type={showPassword ? "text" : "password"}
                maxLength={128}
                autoComplete="new-password"
                value={fields.password}
                onChange={(event) => update("password", event.target.value)}
              />
              <button
                type="button"
                className="button secondary"
                aria-controls="pass-password"
                aria-pressed={showPassword}
                aria-label={showPassword ? "仮のパスワードを隠す" : "仮のパスワードを表示"}
                onClick={() => setShowPassword(!showPassword)}
              >
                <Icon name={showPassword ? "eyeOff" : "eye"} size={17} />
                {showPassword ? "隠す" : "表示"}
              </button>
            </div>
          </div>
          <label>
            発行日時
            <input
              required
              type="datetime-local"
              value={fields.issuedAt}
              onChange={(event) => update("issuedAt", event.target.value)}
              readOnly={started}
            />
          </label>
          <label>
            有効期限
            <input
              required
              type="datetime-local"
              value={fields.expiresAt}
              onChange={(event) => update("expiresAt", event.target.value)}
            />
          </label>
        </div>
        {!pass && (
          <label className="check-field">
            <input
              type="checkbox"
              checked={fields.startNow}
              onChange={(event) => update("startNow", event.target.checked)}
            />
            渡し済みとして利用開始を記録する
          </label>
        )}
        {error && <Feedback message={error} />}
      </div>
      <div className="editor-footer">
        <AppLink
          className="button secondary"
          href={pass ? `/passes?record=${encodeURIComponent(pass.id)}` : "/passes"}
        >
          キャンセル
        </AppLink>
        <button type="submit" className="button primary" disabled={busy || (!pass && !available)}>
          <Icon name={pass ? "check" : "plus"} />
          {pass ? "変更を保存" : "パスを発行"}
        </button>
      </div>
    </form>
  );
}

function EditorContent({
  records,
  networks,
  now,
}: {
  records: Pass[];
  networks: Network[];
  now: number;
}) {
  const [id] = useState(() => new URLSearchParams(window.location.search).get("edit"));
  const [baseline] = useState(() => records.find((pass) => pass.id === id) ?? null);
  const back = (
    <AppLink href="/passes" className="text-link back-link">
      <Icon name="back" size={17} />
      発行履歴へ
    </AppLink>
  );
  return (
    <>
      <PageHeader
        title={id ? "発行記録を編集" : "パスの新規発行"}
        description={
          id
            ? "記録の内容を確認し、必要な項目を更新します。"
            : "来客・業者に渡す一時Wi-Fiパスを記録します。"
        }
        back={back}
      />
      {id && !baseline ? (
        <div className="panel">
          <EmptyState title="発行記録が見つかりません" />
        </div>
      ) : (
        <PassForm pass={baseline} networks={networks} now={now} />
      )}
    </>
  );
}

export function PassEditor() {
  const { data, now } = useWorkspace();
  if (data && now !== null)
    return <EditorContent records={data.passes} networks={data.networks} now={now} />;
  return (
    <>
      <PageHeader
        title="パスの新規発行"
        description="来客・業者に渡す一時Wi-Fiパスを記録します。"
      />
      {now === null && <Loading />}
    </>
  );
}
