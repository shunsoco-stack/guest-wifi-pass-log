"use client";

import { useState } from "react";
import { jstDateTime } from "@/lib/dates";
import { cancelPass, collectPass, getPassStatus, PASS_KIND_LABELS, startPass } from "@/lib/passes";
import { editStoredPass } from "@/lib/storage";
import type { Pass } from "@/lib/types";
import { ConfirmDialog, type Confirmation } from "./confirm-dialog";
import { Icon } from "./icon";
import { AppLink, Feedback, StatusBadge } from "./ui";
import { transact } from "./use-workspace";

export function PassRecord({
  pass,
  now,
  onClose,
  onNotice,
}: {
  pass: Pass;
  now: number;
  onClose: () => void;
  onNotice: (message: string) => void;
}) {
  const [visible, setVisible] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const status = getPassStatus(pass, now);

  async function run(action: typeof startPass, message: string, close = false) {
    setBusy(true);
    setError("");
    onNotice("");
    const result = await transact((storage, currentTime) =>
      editStoredPass(storage, pass, (data, latest) => action(data, latest.id, currentTime)),
    );
    setBusy(false);
    if (!result.ok) {
      setError(result.error);
      return;
    }
    setVisible(false);
    if (close) onClose();
    onNotice(message);
  }

  function confirmCancellation() {
    setConfirmation({
      title: "発行記録を取り消しますか？",
      description: `${pass.recipient}に発行した「${pass.ssid}」の記録を削除します。`,
      actionLabel: "発行を取り消す",
      onConfirm: () => void run(cancelPass, "発行記録を取り消しました。", true),
    });
  }

  return (
    <section
      className="panel record-panel"
      id="record-detail"
      tabIndex={-1}
      aria-labelledby="record-heading"
    >
      <div className="section-top">
        <div className="card-heading">
          <span className="icon-well">
            <Icon name="history" />
          </span>
          <div>
            <h2 id="record-heading">{pass.recipient}</h2>
            <p>{PASS_KIND_LABELS[pass.kind]}の発行記録</p>
          </div>
        </div>
        <button className="button secondary" type="button" onClick={onClose}>
          詳細を閉じる
        </button>
      </div>
      <div className="record-body">
        <StatusBadge status={status} />
        <dl className="record-grid">
          <div>
            <dt>担当者</dt>
            <dd>{pass.owner}</dd>
          </div>
          <div>
            <dt>目的</dt>
            <dd>{pass.purpose}</dd>
          </div>
          <div>
            <dt>接続先（SSID）</dt>
            <dd className="ssid">{pass.ssid}</dd>
          </div>
          <div>
            <dt>発行日時（JST）</dt>
            <dd>{jstDateTime(pass.issuedAt)}</dd>
          </div>
          <div>
            <dt>有効期限（JST）</dt>
            <dd>{jstDateTime(pass.expiresAt)}</dd>
          </div>
          <div>
            <dt>利用開始（JST）</dt>
            <dd>{pass.startedAt ? jstDateTime(pass.startedAt) : "—"}</dd>
          </div>
          <div>
            <dt>回収（JST）</dt>
            <dd>{pass.collectedAt ? jstDateTime(pass.collectedAt) : "—"}</dd>
          </div>
          <div>
            <dt>仮のパスワード</dt>
            <dd className="secret-line">
              <span className="ssid">{visible ? pass.password : "••••••••"}</span>
              <button
                className="button secondary"
                type="button"
                aria-pressed={visible}
                aria-label={visible ? "仮のパスワードを隠す" : "仮のパスワードを表示"}
                onClick={() => setVisible(!visible)}
              >
                <Icon name={visible ? "eyeOff" : "eye"} size={17} />
                {visible ? "隠す" : "表示"}
              </button>
            </dd>
          </div>
        </dl>
        {error && <Feedback message={error} />}
        <div className="record-actions">
          {status === "pending" && (
            <button
              className="button primary"
              type="button"
              disabled={busy}
              onClick={() => void run(startPass, "利用開始を記録しました。")}
            >
              利用開始
            </button>
          )}
          {(status === "active" || status === "expired") && (
            <button
              className="button primary"
              type="button"
              disabled={busy}
              onClick={() => void run(collectPass, "回収を記録しました。")}
            >
              回収
            </button>
          )}
          {status !== "collected" && (
            <AppLink
              className="button secondary"
              href={`/passes/new?edit=${encodeURIComponent(pass.id)}`}
            >
              <Icon name="edit" size={17} />
              編集
            </AppLink>
          )}
          {pass.startedAt === null && pass.collectedAt === null && (
            <button
              className="button danger-text"
              type="button"
              disabled={busy}
              onClick={confirmCancellation}
            >
              発行を取り消す
            </button>
          )}
        </div>
      </div>
      {confirmation && (
        <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
      )}
    </section>
  );
}
