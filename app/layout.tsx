import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "雾港来信｜固定六人完整在线剧本杀",
  description:
    "六份独立角色本、两轮十二条线索、全员投票与完整复盘。自动主持人乌鸦带你走完《雾港来信》。",
  metadataBase: new URL("https://miju-mystery-0727.red-dill-8310.chatgpt.site"),
  openGraph: {
    title: "雾港来信｜一桩密室案，两只相差二十分钟的钟",
    description: "固定六人、完整剧本。创建房间并邀请朋友在线推理。",
    images: ["/og.png"],
    locale: "zh_CN",
    type: "website",
  },
  twitter: {
    card: "summary_large_image",
    title: "雾港来信｜固定六人完整剧本",
    description: "六份角色本、十二条线索与完整复盘。",
    images: ["/og.png"],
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
