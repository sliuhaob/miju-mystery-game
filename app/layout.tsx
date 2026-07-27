import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "谜局 MIJU｜自带主持人的在线剧本杀",
  description:
    "不用等主持人，从角色分配到线索搜证，AI 主持人乌鸦陪你和朋友走到真相。",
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
