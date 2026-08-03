import type { Metadata } from "next";
import { headers } from "next/headers";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host");
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host?.startsWith("localhost") ? "http" : "https");
  const metadataBase = new URL(
    host
      ? `${protocol}://${host}`
      : "https://miju-mystery-0727.red-dill-8310.chatgpt.site",
  );
  const image = new URL("/og.png", metadataBase).toString();
  return {
    title: "雾港来信｜固定六人完整在线剧本杀",
    description:
      "六份完整角色本、十八张线索、双时间轴与五项封存答案。自动主持人乌鸦带六名玩家走完两小时《雾港来信》。",
    metadataBase,
    openGraph: {
      title: "雾港来信｜一桩密室案，两只相差二十分钟的钟",
      description: "固定六人、真正两小时、实时多人房间。创建房间并邀请朋友在线推理。",
      images: [image],
      locale: "zh_CN",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: "雾港来信｜固定六人完整剧本",
      description: "六份角色本、十八张线索、十二阶段与完整复盘。",
      images: [image],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
