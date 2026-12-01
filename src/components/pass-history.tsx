"use client";

import { useState } from "react";
import { createCsv, csvFilename } from "@/lib/csv";
import { jstDateTime, parseJstInput } from "@/lib/dates";
import {
  filterPasses,
  getDashboard,
  getPassStatus,
  PASS_KIND_LABELS,
  PASS_STATUS_LABELS,
} from "@/lib/passes";
import type { Data, Pass, PassStatus } from "@/lib/types";
import { downloadFile } from "./download-file";
import { Icon } from "./icon";
import { PassRecord } from "./pass-record";
import { EmptyState, Feedback, Loading, NewPassLink, PageHeader, StatusBadge } from "./ui";
import { useWorkspace } from "./use-workspace";

type Filters = {
  from: string;
  to: string;
  kind: Pass["kind"] | "";
  status: PassStatus | "";
  ssid: string;
  recipient: string;
};

const emptyFilters: Filters = { from: "", to: "", kind: "", status: "", ssid: "", recipient: "" };

function readHistorySearch() {
  const query = new URLSearchParams(window.location.search);
  const status = query.get("status") ?? "";
  const readDate = (key: string) => {
    const value = query.get(key) ?? "";
    return parseJstInput(value + "T00:00") ? value : "";
  };
  const filters: Filters = {
    ...emptyFilters,
    from: readDate("from"),
    to: readDate("to"),
    status: Object.hasOwn(PASS_STATUS_LABELS, status) ? (status as PassStatus) : "",
  };
  return {
    filters,
    record: query.get("record"),
    expiring: query.get("window") === "expiring",
  };
}

function HistoryContent({ data, now }: { data: Data; now: number }) {
  const [initial] = useState(readHistorySearch);
  const [filters, setFilters] = useState<Filters>(initial.filters);
  const [expiring, setExpiring] = useState(initial.expiring);
  const [recordId, setRecordId] = useState(initial.record);
  const [notice, setNotice] = useState("");
  const datesReversed = Boolean(filters.from && filters.to && filters.from > filters.to);
  const expiringIds = expiring
    ? new Set(getDashboard(data, now).expiring.map((pass) => pass.id))
    : null;
  const matches = filterPasses(
    data,
    {
      from: filters.from || undefined,
      to: filters.to || undefined,
      kind: filters.kind || undefined,
      recipient: filters.recipient,
      status: filters.status || undefined,
    },
    now,
  ).filter(
    (pass) =>
      (!filters.ssid || pass.ssid === filters.ssid) && (!expiringIds || expiringIds.has(pass.id)),
  );
  const ssids = [
    ...new Set([
      ...data.networks.map((network) => network.ssid),
      ...data.passes.map((pass) => pass.ssid),
    ]),
  ].sort();
  const selected = data.passes.find((pass) => pass.id === recordId);

  function changeFilter<K extends keyof Filters>(key: K, value: Filters[K]) {
    setFilters((previous) => ({ ...previous, [key]: value }));
  }

  function openRecord(id: string) {
    setRecordId(id);
    setNotice("");
    window.requestAnimationFrame(() => document.getElementById("record-detail")?.focus());
  }

  return (
    <>
      {notice && <Feedback message={notice} tone="success" />}
      {selected && (
        <PassRecord
          key={selected.id}
          pass={selected}
          now={now}
          onClose={() => setRecordId(null)}
          onNotice={setNotice}
        />
      )}
      {recordId && !selected && (
        <Feedback message="この発行記録は見つかりません。別のタブで取り消された可能性があります。" />
      )}
      <section className="panel filter-panel" aria-labelledby="filter-heading">
        <div className="filter-heading">
          <h2 id="filter-heading">
            <Icon name="filter" />
            絞り込み
          </h2>
          <button
            className="text-link"
            onClick={() => {
              setFilters(emptyFilters);
              setExpiring(false);
            }}
            type="button"
          >
            条件をクリア
          </button>
        </div>
        <div className="filter-fields">
          <label>
            発行日（開始）
            <input
              type="date"
              value={filters.from}
              onChange={(event) => changeFilter("from", event.target.value)}
            />
          </label>
          <label>
            発行日（終了）
            <input
              type="date"
              value={filters.to}
              onChange={(event) => changeFilter("to", event.target.value)}
            />
          </label>
          <label>
            種別
            <select
              value={filters.kind}
              onChange={(event) => changeFilter("kind", event.target.value as Filters["kind"])}
            >
              <option value="">すべて</option>
              <option value="visitor">来客</option>
              <option value="vendor">業者</option>
            </select>
          </label>
          <label>
            接続先（SSID）
            <select
              value={filters.ssid}
              onChange={(event) => changeFilter("ssid", event.target.value)}
            >
              <option value="">すべて</option>
              {ssids.map((ssid) => (
                <option key={ssid}>{ssid}</option>
              ))}
            </select>
          </label>
          <label>
            渡し先
            <input
              type="search"
              placeholder="渡し先で検索"
              value={filters.recipient}
              onChange={(event) => changeFilter("recipient", event.target.value)}
            />
          </label>
          <label>
            状態
            <select
              value={filters.status}
              onChange={(event) => changeFilter("status", event.target.value as Filters["status"])}
            >
              <option value="">すべて</option>
              {Object.entries(PASS_STATUS_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </label>
        </div>
        {expiring && (
          <label className="check-field">
            <input type="checkbox" checked={expiring} onChange={() => setExpiring(false)} />
            終了まで2時間以内
          </label>
        )}
        {datesReversed && (
          <Feedback message="発行日の終了は、開始と同じ日かそれ以降を指定してください。" />
        )}
      </section>
      <section className="panel history-panel" aria-labelledby="history-heading">
        <div className="section-top">
          <div className="card-heading">
            <span className="icon-well">
              <Icon name="history" />
            </span>
            <div>
              <h2 id="history-heading">発行の一覧</h2>
              <p aria-live="polite">{datesReversed ? 0 : matches.length} 件の発行記録</p>
            </div>
          </div>
          <button
            className="button secondary"
            type="button"
            disabled={datesReversed || matches.length === 0}
            onClick={() => {
              const currentTime = Date.now();
              downloadFile(
                createCsv(matches, currentTime),
                csvFilename(currentTime),
                "text/csv;charset=utf-8",
              );
            }}
          >
            <Icon name="download" />
            CSVを書き出す
          </button>
        </div>
        {!datesReversed && matches.length ? (
          <div className="table-scroll" tabIndex={0} role="region" aria-label="発行記録の一覧">
            <table className="history-table">
              <thead>
                <tr>
                  <th scope="col">渡し先</th>
                  <th scope="col">接続先（SSID）</th>
                  <th scope="col">発行日時</th>
                  <th scope="col">有効期限</th>
                  <th scope="col">状態</th>
                  <th scope="col">操作</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((pass) => (
                  <tr key={pass.id}>
                    <td>
                      <strong>{pass.recipient}</strong>
                      <small>{PASS_KIND_LABELS[pass.kind]}</small>
                    </td>
                    <td className="ssid">{pass.ssid}</td>
                    <td>{jstDateTime(pass.issuedAt)}</td>
                    <td>{jstDateTime(pass.expiresAt)}</td>
                    <td>
                      <StatusBadge status={getPassStatus(pass, now)} />
                    </td>
                    <td>
                      <button
                        type="button"
                        className="text-link"
                        aria-label={`${pass.recipient}の記録の詳細`}
                        onClick={() => openRecord(pass.id)}
                      >
                        詳細
                        <Icon name="chevron" size={15} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <EmptyState
            title="条件に一致する発行記録はありません"
            description="絞り込み条件を変えてお試しください。"
          />
        )}
      </section>
    </>
  );
}

export function PassHistory() {
  const { data, now } = useWorkspace();
  return (
    <>
      <PageHeader
        title="発行履歴"
        description="発行したパスの詳細を開き、利用開始や回収を記録できます。"
        action={<NewPassLink />}
      />
      {now === null && <Loading />}
      {data && now !== null && <HistoryContent data={data} now={now} />}
    </>
  );
}
