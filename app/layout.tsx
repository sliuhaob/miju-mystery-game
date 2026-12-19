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
  const image = new URL("/harbor.webp", metadataBase).toString();
  return {
    title: "谜局｜雾港来信与雪夜终幕 · 单人推理和六人剧本杀",
    description:
      "在《雾港来信》里扮演记者，或走进《雪夜终幕》成为录音师。独自调查，或邀请五位朋友一起在线推理。",
    metadataBase,
    openGraph: {
      title: "谜局｜雾港来信与雪夜终幕 · 单人推理和六人剧本杀",
      description: "在《雾港来信》里扮演记者，或走进《雪夜终幕》成为录音师。独自调查，或邀请五位朋友一起在线推理。",
      images: [image],
      locale: "zh_CN",
      type: "website",
    },
    twitter: {
      card: "summary_large_image",
      title: "谜局｜雾港来信与雪夜终幕 · 单人推理和六人剧本杀",
      description: "六份角色本、十八张线索、十二阶段与完整复盘。",
      images: [image],
    },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
