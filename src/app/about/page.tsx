import { Icon } from "@/components/icon";
import { PageHeader } from "@/components/ui";

export const metadata = { title: "このデモについて" };

export default function AboutPage() {
  return (
    <>
      <PageHeader
        title="このデモについて"
        description="受付・総務が来客や業者に渡す、一時Wi-Fiパスの発行記録です。"
      />
      <div className="article-stack">
        <section className="panel info-panel">
          <div className="card-heading">
            <span className="icon-well">
              <Icon name="building" />
            </span>
            <h2>（架空）緑町オフィス</h2>
          </div>
          <p>
            デモ用の架空データです。事業所、渡し先、担当者、SSID、パスワードはサンプルです。ここで発行したパスは、実際のWi-Fiへの接続には使用できません。
          </p>
        </section>
        <section className="panel info-panel">
          <div className="card-heading">
            <span className="icon-well">
              <Icon name="archive" />
            </span>
            <h2>保存先と日時</h2>
          </div>
          <p>
            発行記録とネットワーク設定は、このブラウザーの localStorage
            に保存します。別の端末へ移すときはJSONバックアップを使います。画面とCSVの日時は日本時間（JST）です。
          </p>
        </section>
        <section className="panel info-panel">
          <h2>作者</h2>
          <p>きんじょー</p>
        </section>
      </div>
    </>
  );
}
