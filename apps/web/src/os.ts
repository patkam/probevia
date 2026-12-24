export type Os = "win" | "mac";

export type NavigatorLike = {
  platform?: string;
  userAgent?: string;
  userAgentData?: { platform?: string };
};

export function detectOs(nav: NavigatorLike): Os {
  const text = [nav.userAgentData?.platform, nav.platform, nav.userAgent]
    .filter(Boolean)
    .join(" ");
  return /mac/i.test(text) ? "mac" : "win";
}

export const osName: Record<Os, string> = { win: "Windows", mac: "macOS" };
