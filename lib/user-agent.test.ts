import { describe, expect, it } from "vitest";
import { describeUserAgent } from "./user-agent";

const CHROME_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36";
const EDGE_WINDOWS =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36 Edg/120.0.0.0";
const SAFARI_MAC =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15";
const FIREFOX_LINUX = "Mozilla/5.0 (X11; Linux x86_64; rv:120.0) Gecko/20100101 Firefox/120.0";
const CHROME_ANDROID =
  "Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36";
const SAFARI_IOS =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1";

describe("describeUserAgent", () => {
  it("returns 'Unknown device' for null", () => {
    expect(describeUserAgent(null)).toBe("Unknown device");
  });

  it("identifies Chrome on Windows", () => {
    expect(describeUserAgent(CHROME_WINDOWS)).toBe("Chrome on Windows");
  });

  it("identifies Edge before Chrome (Edge UAs also contain 'Chrome/')", () => {
    expect(describeUserAgent(EDGE_WINDOWS)).toBe("Edge on Windows");
  });

  it("identifies Safari on macOS", () => {
    expect(describeUserAgent(SAFARI_MAC)).toBe("Safari on macOS");
  });

  it("identifies Firefox on Linux", () => {
    expect(describeUserAgent(FIREFOX_LINUX)).toBe("Firefox on Linux");
  });

  it("identifies Chrome on Android", () => {
    expect(describeUserAgent(CHROME_ANDROID)).toBe("Chrome on Android");
  });

  it("identifies Safari on iOS", () => {
    expect(describeUserAgent(SAFARI_IOS)).toBe("Safari on iOS");
  });

  it("falls back to just the browser name when the OS is unrecognized", () => {
    expect(describeUserAgent("Chrome/120.0.0.0")).toBe("Chrome");
  });

  it("falls back to 'Browser' for a completely unrecognized user agent", () => {
    expect(describeUserAgent("SomeBot/1.0")).toBe("Browser");
  });
});
