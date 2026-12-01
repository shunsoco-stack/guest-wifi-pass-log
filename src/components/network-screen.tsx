"use client";

import { useState, type FormEvent } from "react";
import { deleteNetwork, saveNetwork } from "@/lib/networks";
import { activePasses } from "@/lib/passes";
import { updateStorage } from "@/lib/storage";
import type { Data, Network } from "@/lib/types";
import { ConfirmDialog, type Confirmation } from "./confirm-dialog";
import { Icon } from "./icon";
import { EmptyState, Feedback, Loading, PageHeader } from "./ui";
import { transact, useWorkspace } from "./use-workspace";

type Edit = Network | "new" | null;

function NetworkForm({
  baseline,
  onClose,
  onSaved,
}: {
  baseline: Network | "new";
  onClose: () => void;
  onSaved: (message: string) => void;
}) {
  const [ssid, setSsid] = useState(baseline === "new" ? "" : baseline.ssid);
  const [limit, setLimit] = useState(baseline === "new" ? "3" : String(baseline.limit));
  const [notes, setNotes] = useState(baseline === "new" ? "" : baseline.notes);
  const [disabled, setDisabled] = useState(baseline === "new" ? false : baseline.disabled);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    const id = baseline === "new" ? crypto.randomUUID() : baseline.id;
    const result = await transact((storage, now) =>
      updateStorage(storage, (data) => {
        const current = data.networks.find((network) => network.id === id);
        if (baseline !== "new" && JSON.stringify(current) !== JSON.stringify(baseline)) {
          return {
            ok: false,
            error: "このネットワークは別のタブで変更されました。一覧から開き直してください。",
          };
        }
        return saveNetwork(data, { id, ssid, limit: Number(limit), notes, disabled }, now);
      }),
    );
    if (result.ok) {
      onSaved(baseline === "new" ? "ネットワークを追加しました。" : "ネットワークを更新しました。");
      return;
    }
    setBusy(false);
    setError(result.error);
  }

  return (
    <form
      id="network-form"
      tabIndex={-1}
      className="panel editor-panel"
      onSubmit={submit}
      noValidate
    >
      <div className="section-top">
        <div className="card-heading">
          <span className="icon-well">
            <Icon name="wifi" />
          </span>
          <h2>{baseline === "new" ? "ネットワークを追加" : "ネットワークを編集"}</h2>
        </div>
      </div>
      <div className="editor-body">
        <div className="form-grid">
          <label>
            接続先（SSID）
            <input
              required
              maxLength={32}
              placeholder="例・Demo-Midorimachi-Guest"
              value={ssid}
              onChange={(event) => setSsid(event.target.value)}
            />
          </label>
          <label>
            同時利用の上限
            <input
              required
              type="number"
              min={1}
              step={1}
              value={limit}
              onChange={(event) => setLimit(event.target.value)}
            />
          </label>
          <label className="full-field">
            備考
            <textarea
              rows={3}
              maxLength={300}
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
            />
          </label>
        </div>
        <label className="check-field">
          <input
            type="checkbox"
            checked={disabled}
            onChange={(event) => setDisabled(event.target.checked)}
          />
          利用停止にする
        </label>
        {error && <Feedback message={error} />}
      </div>
      <div className="editor-footer">
        <button className="button secondary" type="button" onClick={onClose}>
          キャンセル
        </button>
        <button className="button primary" type="submit" disabled={busy}>
          <Icon name="check" />
          保存する
        </button>
      </div>
    </form>
  );
}

export function Networks() {
  const { data, now } = useWorkspace();
  const [edit, setEdit] = useState<Edit>(null);
  const [confirm, setConfirm] = useState<Confirmation | null>(null);
  const [notice, setNotice] = useState<{ message: string; tone: "error" | "success" } | null>(null);

  function openEditor(network: Exclude<Edit, null>) {
    setNotice(null);
    setEdit(network);
    window.requestAnimationFrame(() => document.getElementById("network-form")?.focus());
  }

  function confirmDelete(network: Network) {
    setConfirm({
      title: "ネットワークを削除しますか？",
      description: `「${network.ssid}」を接続先の一覧から削除します。過去の発行記録は履歴に残ります。`,
      actionLabel: "削除する",
      onConfirm: async () => {
        const result = await transact((storage, currentTime) =>
          updateStorage(storage, (latest) => {
            const current = latest.networks.find((item) => item.id === network.id);
            if (JSON.stringify(current) !== JSON.stringify(network))
              return {
                ok: false,
                error: "別のタブで接続先が変更されました。一覧で内容を確認してください。",
              };
            return deleteNetwork(latest, network.id, currentTime);
          }),
        );
        setNotice(
          result.ok
            ? { tone: "success", message: "ネットワークを削除しました。" }
            : { tone: "error", message: result.error },
        );
      },
    });
  }

  return (
    <>
      <PageHeader
        title="ネットワーク"
        description="パスを発行できる接続先と、同時に使えるパスの上限を管理します。"
        action={
          <button
            className="button primary"
            type="button"
            disabled={!data}
            onClick={() => openEditor("new")}
          >
            <Icon name="plus" />
            ネットワークを追加
          </button>
        }
      />
      {now === null && <Loading />}
      {notice && <Feedback {...notice} />}
      {data && now !== null && (
        <>
          {edit && (
            <NetworkForm
              key={edit === "new" ? edit : edit.id}
              baseline={edit}
              onClose={() => setEdit(null)}
              onSaved={(message) => {
                setEdit(null);
                setNotice({ message, tone: "success" });
              }}
            />
          )}
          {data.networks.length > 0 ? (
            <div className="network-grid">
              {data.networks.map((network) => (
                <NetworkCard
                  key={network.id}
                  data={data}
                  network={network}
                  now={now}
                  onEdit={() => openEditor(network)}
                  onDelete={() => confirmDelete(network)}
                />
              ))}
            </div>
          ) : (
            <div className="panel">
              <EmptyState
                title="接続先がありません"
                description="ネットワークを追加すると、発行画面で選べるようになります。"
              />
            </div>
          )}
        </>
      )}
      {confirm && <ConfirmDialog confirmation={confirm} onClose={() => setConfirm(null)} />}
    </>
  );
}

function NetworkCard({
  data,
  network,
  now,
  onEdit,
  onDelete,
}: {
  data: Data;
  network: Network;
  now: number;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const active = activePasses(data, network.id, now).length;
  return (
    <section className="panel network-card">
      <div className="network-top">
        <span className="icon-well">
          <Icon name="wifi" />
        </span>
        <span className={`badge ${network.disabled ? "pending" : "active"}`}>
          <span className="status-dot" />
          {network.disabled ? "利用停止中" : "利用可能"}
        </span>
      </div>
      <h2 className="ssid">{network.ssid}</h2>
      <p>{network.notes || "備考なし"}</p>
      <div className="utilization">
        <div>
          <span>現在の同時利用</span>
          <strong>
            {active} / {network.limit} 件
          </strong>
        </div>
        <meter
          min={0}
          max={network.limit}
          value={Math.min(active, network.limit)}
          aria-label="同時利用の上限に対する利用件数"
        />
      </div>
      <div className="network-actions">
        <button type="button" className="button secondary" onClick={onEdit}>
          <Icon name="edit" size={17} />
          編集
        </button>
        <button type="button" className="button danger-text" onClick={onDelete}>
          削除
        </button>
      </div>
    </section>
  );
}
