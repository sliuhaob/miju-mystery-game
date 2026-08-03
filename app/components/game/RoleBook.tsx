import { Check, Eye, LockKeyhole, X } from "lucide-react";
import type { RoomPlayer } from "../../useMultiplayerRoom";

export function RoleBook({
  player,
  phase,
  onClose,
  onRevealIdentity,
}: {
  player: RoomPlayer;
  phase: number;
  onClose: () => void;
  onRevealIdentity: () => void;
}) {
  return (
    <div className="role-book-backdrop" role="presentation">
      <section className="role-book v2-role-book" role="dialog" aria-modal="true" aria-label="我的完整角色本">
        <button className="role-book-close" onClick={onClose} aria-label="关闭角色本">
          <X size={18} />
        </button>
        <span className="eyebrow">PRIVATE DOSSIER · 仅你可见</span>
        <h2>{player.role}</h2>
        <p className="role-subtitle">{player.roleDescription}</p>
        <div className="v2-role-status">
          {player.identityRevealed ? (
            <span><Check size={15} /> 身份已公开，不能撤回</span>
          ) : (
            <button
              onClick={() => {
                if (window.confirm("公开后所有玩家都会看到你的角色名和公开身份，且不能撤回。确认公开吗？")) {
                  onRevealIdentity();
                }
              }}
            >
              <Eye size={15} /> 公开身份
            </button>
          )}
        </div>
        <div className="role-book-section">
          <h3>成长背景</h3>
          <p>{player.background}</p>
        </div>
        <div className="role-book-section">
          <h3>人物关系</h3>
          <ul>{player.relationships?.map((item) => <li key={item}>{item}</li>)}</ul>
        </div>
        <div className="role-book-section">
          <h3>第一幕 · 你所知道的事</h3>
          <p>{player.openingScript}</p>
        </div>
        <div className="role-book-section secret-section">
          <h3><LockKeyhole size={15} /> 绝密信息</h3>
          <p>{player.secret}</p>
        </div>
        <div className="role-book-columns">
          <div className="role-book-section">
            <h3>个人任务</h3>
            <ul>{player.objectives?.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
          <div className="role-book-section">
            <h3>当夜时间线</h3>
            <ul>{player.timeline?.map((item) => <li key={item}>{item}</li>)}</ul>
          </div>
        </div>
        <div className={`role-book-section second-act ${phase >= 5 ? "unlocked" : ""}`}>
          <h3>第二幕补充</h3>
          <p>{phase >= 5 ? player.secondAct : "全港断电事件发生后解锁。"}</p>
        </div>
      </section>
    </div>
  );
}
