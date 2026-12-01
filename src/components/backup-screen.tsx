"use client";

import { useState, type ChangeEvent } from "react";
import { parseBackup, serializeBackup } from "@/lib/backup";
import { jstDate } from "@/lib/dates";
import { importStorage, readStorage, resetStorage } from "@/lib/storage";
import { ConfirmDialog, type Confirmation } from "./confirm-dialog";
import { downloadFile } from "./download-file";
import { Icon } from "./icon";
import { Feedback, PageHeader } from "./ui";
import { transact, useWorkspace } from "./use-workspace";

export function BackupScreen() {
  const { data, now } = useWorkspace();
  const [feedback, setFeedback] = useState<{ message: string; tone: "error" | "success" } | null>(
    null,
  );
  const [confirmation, setConfirmation] = useState<Confirmation | null>(null);
  const [busy, setBusy] = useState(false);

  function exportBackup() {
    if (!data) return;
    downloadFile(
      serializeBackup(data),
      `guest-wifi-pass-log-${jstDate(Date.now())}.json`,
      "application/json",
    );
    setFeedback({ message: "JSONバックアップを書き出しました。", tone: "success" });
  }

  async function selectBackup(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file || !data) return;
    setFeedback(null);
    setBusy(true);
    try {
      const backup = parseBackup(await file.text());
      if (!backup.ok) {
        setFeedback({ tone: "error", message: backup.error });
        return;
      }
      const expected = data;
      setConfirmation({
        title: "バックアップを読み込みますか？",
        description: `「${file.name}」の発行記録 ${backup.data.passes.length} 件とネットワーク ${backup.data.networks.length} 件で、このブラウザーのデータを置き換えます。`,
        actionLabel: "読み込む",
        onConfirm: async () => {
          setBusy(true);
          const result = await transact((storage) => importStorage(storage, backup.data, expected));
          setBusy(false);
          setFeedback(
            result.ok
              ? { tone: "success", message: "バックアップを読み込みました。" }
              : { tone: "error", message: result.error },
          );
        },
      });
    } catch {
      setFeedback({
        tone: "error",
        message: "ファイルを読み取れませんでした。JSONバックアップを選び直してください。",
      });
    } finally {
      setBusy(false);
    }
  }

  function confirmReset() {
    const expected = data;
    setFeedback(null);
    setConfirmation({
      title: "既定データに戻しますか？",
      description: "現在の発行記録とネットワーク設定を、最初のデモデータに戻します。",
      actionLabel: "既定データに戻す",
      onConfirm: async () => {
        setBusy(true);
        const result = await transact((storage, currentTime) => {
          const latest = readStorage(storage, currentTime);
          if (
            latest.ok ? JSON.stringify(latest.data) !== JSON.stringify(expected) : expected !== null
          ) {
            return {
              ok: false,
              error:
                "別のタブで保存データが変わりました。最新の状態を確認してから操作してください。",
            };
          }
          return resetStorage(storage, currentTime);
        });
        setBusy(false);
        setFeedback(
          result.ok
            ? { tone: "success", message: "既定のデモデータに戻しました。" }
            : { tone: "error", message: result.error },
        );
      },
    });
  }

  return (
    <>
      <PageHeader
        title="バックアップ"
        description="このブラウザーに保存したデータを、ファイルに保存したり復元したりできます。"
      />
      {feedback && <Feedback {...feedback} />}
      <div className="article-stack">
        <section className="panel info-panel">
          <div className="card-heading">
            <span className="icon-well">
              <Icon name="archive" />
            </span>
            <h2>JSONバックアップ</h2>
          </div>
          <p>
            発行記録とネットワーク設定をまとめて保存します。JSONファイルには仮のパスワードが含まれます。
          </p>
          <div className="backup-actions">
            <button
              className="button secondary"
              type="button"
              disabled={!data || busy}
              onClick={exportBackup}
            >
              <Icon name="download" />
              バックアップを書き出す（JSON）
            </button>
            <div className="file-picker">
              <input
                id="import-backup"
                className="visually-hidden"
                type="file"
                accept=".json,application/json"
                disabled={!data || busy}
                onChange={selectBackup}
              />
              <label htmlFor="import-backup" className="button secondary">
                <Icon name="upload" />
                バックアップを読み込む（JSON）
              </label>
            </div>
          </div>
        </section>
        <section className="panel info-panel destructive-panel">
          <div className="card-heading">
            <span className="icon-well danger">
              <Icon name="reset" />
            </span>
            <h2>既定データに戻す</h2>
          </div>
          <p>発行記録と設定を、現在の日本時間に合わせたデモデータに置き換えます。</p>
          <div className="backup-actions">
            <button
              className="button danger-text"
              type="button"
              disabled={now === null || busy}
              onClick={confirmReset}
            >
              既定データに戻す
            </button>
          </div>
        </section>
      </div>
      {confirmation && (
        <ConfirmDialog confirmation={confirmation} onClose={() => setConfirmation(null)} />
      )}
    </>
  );
}
