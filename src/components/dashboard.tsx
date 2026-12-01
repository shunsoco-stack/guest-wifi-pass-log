"use client";

import { jstDate, jstDateTime, jstTime } from "@/lib/dates";
import { getDashboard, getPassStatus, PASS_KIND_LABELS } from "@/lib/passes";
import type { Pass } from "@/lib/types";
import { Icon, type IconName } from "./icon";
import { AppLink, EmptyState, Loading, NewPassLink, PageHeader, StatusBadge } from "./ui";
import { useWorkspace } from "./use-workspace";

function remainingTime(expiresAt: string, now: number) {
  const minutes = Math.max(1, Math.ceil((Date.parse(expiresAt) - now) / 60_000));
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `残り ${minutes} 分`;
  return rest === 0 ? `残り ${hours} 時間` : `残り ${hours} 時間 ${rest} 分`;
}

function PriorityCard({
  title,
  caption,
  tone,
  icon,
  records,
  now,
}: {
  title: string;
  caption: string;
  tone: "danger" | "warning";
  icon: IconName;
  records: Pass[];
  now: number;
}) {
  const expired = tone === "danger";
  const href = expired ? "/passes?status=expired" : "/passes?window=expiring";
  return (
    <section className={`panel priority-card ${tone}`}>
      <div className="priority-top">
        <div className="card-heading">
          <span className={`icon-well ${tone}`}>
            <Icon name={icon} />
          </span>
          <div>
            <h2>{title}</h2>
            <p>{caption}</p>
          </div>
        </div>
        <span className={`count ${tone}`}>
          <strong>{records.length}</strong> 件
        </span>
      </div>
      {records.length ? (
        <ul className="priority-list">
          {records.slice(0, 3).map((pass) => (
            <li key={pass.id}>
              <AppLink
                href={`/passes?record=${encodeURIComponent(pass.id)}`}
                className="priority-item"
              >
                <div>
                  <strong>{pass.recipient}</strong>
                  <small>{pass.ssid}</small>
                </div>
                <div className="priority-time">
                  <strong>{expired ? "期限切れ" : remainingTime(pass.expiresAt, now)}</strong>
                  <small>
                    {jstDate(pass.expiresAt) === jstDate(now)
                      ? jstTime(pass.expiresAt)
                      : jstDateTime(pass.expiresAt)}{" "}
                    まで
                  </small>
                </div>
                <Icon name="chevron" size={17} />
              </AppLink>
            </li>
          ))}
        </ul>
      ) : (
        <EmptyState
          title={
            expired ? "期限切れの未回収パスはありません" : "2時間以内に期限を迎えるパスはありません"
          }
        />
      )}
      <AppLink className="text-link priority-link" href={href}>
        {expired ? "未回収のパスを見る" : "対象のパスを見る"}
        <Icon name="arrow" size={17} />
      </AppLink>
    </section>
  );
}

export function Dashboard() {
  const { data, now } = useWorkspace();
  const board = data && now !== null ? getDashboard(data, now) : null;
  return (
    <>
      <PageHeader
        title="今見るべきこと"
        description="期限と回収状況を確認し、今日の発行を記録します。"
        action={<NewPassLink />}
      />
      {now === null && <Loading />}
      {board && now !== null && (
        <>
          <div className="priority-grid">
            <PriorityCard
              title="期限切れ・未回収"
              caption="期限を過ぎたパス"
              tone="danger"
              icon="alert"
              records={board.overdue}
              now={now}
            />
            <PriorityCard
              title="まもなく期限"
              caption="終了まで2時間以内"
              tone="warning"
              icon="clock"
              records={board.expiring}
              now={now}
            />
          </div>
          <section className="panel today-panel">
            <div className="section-top">
              <div className="card-heading">
                <span className="icon-well">
                  <Icon name="calendar" />
                </span>
                <div>
                  <h2>今日の発行</h2>
                  <p>{board.today.length} 件の発行記録</p>
                </div>
              </div>
              <AppLink
                href={`/passes?from=${jstDate(now)}&to=${jstDate(now)}`}
                className="text-link"
              >
                今日の履歴
                <Icon name="arrow" size={17} />
              </AppLink>
            </div>
            {board.today.length ? (
              <div
                className="table-scroll"
                tabIndex={0}
                role="region"
                aria-label="今日の発行の一覧"
              >
                <table>
                  <thead>
                    <tr>
                      <th scope="col">渡し先</th>
                      <th scope="col">接続先（SSID）</th>
                      <th scope="col">発行</th>
                      <th scope="col">有効期限</th>
                      <th scope="col">状態</th>
                    </tr>
                  </thead>
                  <tbody>
                    {board.today.map((pass) => (
                      <tr key={pass.id}>
                        <td>
                          <AppLink
                            className="table-link"
                            href={`/passes?record=${encodeURIComponent(pass.id)}`}
                          >
                            {pass.recipient}
                          </AppLink>
                          <small>{PASS_KIND_LABELS[pass.kind]}</small>
                        </td>
                        <td className="ssid">{pass.ssid}</td>
                        <td>{jstTime(pass.issuedAt)}</td>
                        <td>
                          {jstDate(pass.expiresAt) === jstDate(now)
                            ? jstTime(pass.expiresAt)
                            : jstDateTime(pass.expiresAt)}
                        </td>
                        <td>
                          <StatusBadge status={getPassStatus(pass, now)} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : (
              <EmptyState title="今日の発行はまだありません" />
            )}
          </section>
          <section className="panel disabled-panel">
            <div className="section-top">
              <div className="card-heading">
                <span className="icon-well">
                  <Icon name="wifi" />
                </span>
                <div>
                  <h2>利用停止中のネットワーク</h2>
                  <p>{board.disabled.length} 件</p>
                </div>
              </div>
              <AppLink className="text-link" href="/networks">
                管理する
                <Icon name="arrow" size={17} />
              </AppLink>
            </div>
            {board.disabled.length > 0 && (
              <ul className="disabled-list">
                {board.disabled.map((network) => (
                  <li key={network.id}>
                    <strong className="ssid">{network.ssid}</strong>
                    <span>{network.notes}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </>
  );
}
