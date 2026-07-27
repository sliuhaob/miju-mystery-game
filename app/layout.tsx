import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "谜局 MIJU｜自带主持人的在线剧本杀",
  description:
    "不用等主持人，从角色分配到线索搜证，AI 主持人乌鸦陪你和朋友走到真相。",
  metadataBase: new URL("https://miju-mystery-0727.red-dill-8310.chatgpt.site"),
  openGraph: {
    title: "谜局｜今晚，谁在说谎？",
    description: "创建房间，邀请朋友，云端同步开玩剧本杀。",
    images: ["/og-miju.png"],
    locale: "zh_CN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "谜局｜今晚，谁在说谎？",
    description: "创建房间，邀请朋友，云端同步开玩剧本杀。",
    images: ["/og-miju.png"],
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
