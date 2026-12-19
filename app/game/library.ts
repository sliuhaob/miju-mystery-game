import { phases } from "./fog-public";

export const library = {
  "fog-v2": {
    title: "雾港来信", english: "Letters from the Mist", era: "民国 · 1937", place: "雾港码头",
    style: "密室推理", cover: "harbor", portraits: "cast", lead: "林晚钟", job: "记者",
    intro: "十年前溺亡的记者，给六个人寄来了信。今夜，一声枪响划破海雾，七号仓库的门却从里面闩着。",
    cast: ["林晚钟", "许雾生", "沈墨", "白筠", "顾淮", "唐梨"],
    phases,
    axis: ["标准时间", "钟楼显示"], fifth: "匿名信作者", escape: "密室出口",
  },
  "snow-v1": {
    title: "雪夜终幕", english: "The Final Curtain", era: "冬夜 · 1998", place: "白桦剧院",
    style: "声轨诡计", cover: "theatre", portraits: "troupe", lead: "叶听澜", job: "录音师",
    intro: "暴雪封住了剧院。你从耳机里听见导演说，“再下一场雪。”可他的麦克风，从头到尾都没亮过。",
    cast: ["叶听澜", "苏言", "宋绮", "梁川", "程岚", "陆北"],
    phases: phases.map((p, i) => ({ ...p, ...([
      { title: "雪封白桦剧院", text: "六位剧组成员留在剧院。核对身份，分清亲耳听见和亲眼见到的事。" },
      { title: "停演通知", text: "独自阅读角色本，找回你与《北归》的往事，梳理今晚的走位。" },
      { title: "谢幕之前", text: "依次说明岗位、留在剧院的原因和你最后一次见到导演的地点。" },
      { title: "没有脚印的雪", text: "每人可搜两次。核对舞台、道具间和监听台，别漏掉旧戏单。" },
      { title: "谁听见了他", text: "导演最后一次露面与最后一句口令，相隔多久？" },
      { title: "旧带转动", text: "备用电源启动。阅读第二幕，想想谁在八年前唱过这一段。" },
      { title: "静音的麦克风", text: "调查分轨、幕布、道具与旧账，判断后台究竟发生了什么。" },
      { title: "排演记录", text: "为六个事件标出发生时刻和当时的舞台状态。" },
      { title: "未署名的人", text: "公开或保留私证，尝试找出被从首演名单上划去的人。" },
      { title: "最后一次联排", text: "每人回应一项质疑，分别指出行凶与寄出红票的证据。" },
      { title: "红票背面", text: "封存凶手、凶器、离场通道、案发时刻与寄票人。" },
      { title: "散场灯亮起", text: "复盘后台命案和八年前被夺走的署名。" },
    ])[i] })),
    axis: ["现场时间", "舞台状态"], fifth: "红票寄件人", escape: "离场通道",
  },
};
export type CaseId = keyof typeof library;
export const caseIds = Object.keys(library) as CaseId[];
export function caseId(value?: unknown): CaseId {
  return value === "snow-v1" ? value : "fog-v2";
}

export function art(file: string) {
  return "url(./" + file + ".webp)";
}
