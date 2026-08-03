import type { PhaseItem, PublicClueLocation, ScriptItem } from "./types";

export const caseInfo: ScriptItem = {
  id: "fog",
  title: "雾港来信",
  subtitle: "民国 · 本格推理 · 固定六人",
  players: 6,
  duration: "3–4小时",
  difficulty: "进阶",
  type: "硬核还原",
  blurb:
    "1937 年，一封署名“十年前的死者”的信，把六位旧识带回雾港。港务署长周敬潮倒在反锁的海关仓库里，而每个人都隐瞒了今晚来这里的真正原因。",
  tone: "fog",
};

export const phases: PhaseItem[] = [
  {
    id: "intro",
    label: "入局",
    title: "雾港，1937",
    text: "轮船的汽笛划破夜色。港务署长周敬潮死在反锁的七号仓库，怀表停在 22:40。请确认自己的身份：你可以隐瞒秘密，但不能编造剧本之外的事实。",
    action: "进入第一幕 · 阅读角色本",
    durationSec: 8 * 60,
  },
  {
    id: "read-act-one",
    label: "第一幕",
    title: "十年前的沉船",
    text: "请阅读角色本中的公开身份、第一幕与个人时间线。十年前的“白鹭号”沉船不是意外；今晚来到这里的人，也没有一个只是为了赴约。",
    action: "我已读完 · 开始第一轮搜证",
    durationSec: 12 * 60,
  },
  {
    id: "search-one",
    label: "一搜",
    title: "第一轮搜证",
    text: "六个区域已经开放。每人可以选择两处调查；所得内容只显示在自己的线索簿中。找到线索后，请自行决定是否在公聊中公开。",
    action: "结束一搜 · 开始第一轮讨论",
    durationSec: 12 * 60,
  },
  {
    id: "discussion-one",
    label: "讨论",
    title: "22:40 的枪声",
    text: "围绕三件事展开讨论：周敬潮为何召集众人、七号仓库如何形成密室、谁能证明自己在 22:40 的位置。十二分钟后，第二轮信息将开放。",
    action: "结束讨论 · 开启第二轮搜证",
    durationSec: 12 * 60,
  },
  {
    id: "search-two",
    label: "二搜",
    title: "被拨慢的钟",
    text: "第二轮区域已经开放，每人仍有两次搜证机会。请将两轮线索交叉比对，特别注意钟楼时间、电报时间与证人口中的时间并不相同。",
    action: "结束二搜 · 进入最终公聊",
    durationSec: 12 * 60,
  },
  {
    id: "final-debate",
    label: "终辩",
    title: "最后十二分钟",
    text: "请完成故事还原并进行最后陈述。凶手必须解释作案时间、凶器、离开密室的方法与动机；只有同时回答四项，才算完整破案。",
    action: "结束讨论 · 全员投票",
    durationSec: 12 * 60,
  },
  {
    id: "vote",
    label: "投票",
    title: "最后指认",
    text: "每位玩家必须选择一名嫌疑人。所有人完成投票后，房主才能揭晓票型与真相。请根据证据指认，不要只凭角色动机。",
    action: "揭晓票型与完整真相",
    durationSec: 6 * 60,
  },
  {
    id: "review",
    label: "复盘",
    title: "海雾散去之后",
    text: "证词已经说完，钟声也回到了正确的位置。现在由乌鸦公开票型，并还原 1927 年沉船与 1937 年七号仓库命案的完整因果。",
    action: "结束本局",
    durationSec: 0,
  },
];

export const clueLocations: PublicClueLocation[] = [
  { clueId: "r1-corpse", round: 1, location: "七号仓库" },
  { clueId: "r1-clock", round: 1, location: "旧钟楼" },
  { clueId: "r1-telegram", round: 1, location: "电报房" },
  { clueId: "r1-contract", round: 1, location: "署长办公室" },
  { clueId: "r1-negative", round: 1, location: "唐氏照相馆" },
  { clueId: "r1-hatch", round: 1, location: "潮汐暗渠" },
  { clueId: "r2-tea", round: 2, location: "七号仓库" },
  { clueId: "r2-spring", round: 2, location: "旧钟楼" },
  { clueId: "r2-witness", round: 2, location: "北栈桥" },
  { clueId: "r2-manifest", round: 2, location: "署长办公室" },
  { clueId: "r2-photo", round: 2, location: "唐氏照相馆" },
  { clueId: "r2-oil", round: 2, location: "潮汐暗渠" },
];

export const phaseDurations = phases.map((phase) => phase.durationSec);
