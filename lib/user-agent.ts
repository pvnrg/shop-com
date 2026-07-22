// Just enough parsing to make the "active sessions" list scannable — not a
// full UA-parsing library. Order matters: Edge/Chrome UAs also contain
// "Safari", and most contain "Mozilla", so the more specific tokens have
// to be checked first.
export function describeUserAgent(userAgent: string | null): string {
  if (!userAgent) return "Unknown device";

  const browser = userAgent.includes("Edg/")
    ? "Edge"
    : userAgent.includes("OPR/")
      ? "Opera"
      : userAgent.includes("Chrome/")
        ? "Chrome"
        : userAgent.includes("Firefox/")
          ? "Firefox"
          : userAgent.includes("Safari/")
            ? "Safari"
            : "Browser";

  // iOS checked before "Mac OS X": an iPhone/iPad UA embeds "like Mac OS X"
  // as a compatibility token (e.g. "iPhone OS 17_0 like Mac OS X"), so
  // checking desktop macOS first would mislabel every iOS device.
  const os = userAgent.includes("Windows")
    ? "Windows"
    : /iPhone|iPad|iPod/.test(userAgent)
      ? "iOS"
      : userAgent.includes("Mac OS X")
        ? "macOS"
        : userAgent.includes("Android")
          ? "Android"
          : userAgent.includes("Linux")
            ? "Linux"
            : "";

  return os ? `${browser} on ${os}` : browser;
}
