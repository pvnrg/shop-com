import { describe, expect, it } from "vitest";
import { isReservedSubdomain, parseSubdomainFromHost, SUBDOMAIN_PATTERN } from "./subdomain";

const ROOT_DOMAIN = "shop.com";

describe("parseSubdomainFromHost", () => {
  it("extracts the subdomain from a production tenant host", () => {
    expect(parseSubdomainFromHost("clothing.shop.com", ROOT_DOMAIN)).toBe("clothing");
  });

  it("returns null for the bare root domain", () => {
    expect(parseSubdomainFromHost("shop.com", ROOT_DOMAIN)).toBeNull();
  });

  it("returns null for www on the root domain", () => {
    expect(parseSubdomainFromHost("www.shop.com", ROOT_DOMAIN)).toBeNull();
  });

  it("returns null for a completely unrelated host", () => {
    expect(parseSubdomainFromHost("evil.com", ROOT_DOMAIN)).toBeNull();
  });

  it("returns null for bare localhost (no tenant)", () => {
    expect(parseSubdomainFromHost("localhost", ROOT_DOMAIN)).toBeNull();
    expect(parseSubdomainFromHost("127.0.0.1", ROOT_DOMAIN)).toBeNull();
  });

  it("extracts the subdomain from a *.localhost dev host", () => {
    expect(parseSubdomainFromHost("clothing.localhost", ROOT_DOMAIN)).toBe("clothing");
  });

  it("strips a port number before parsing", () => {
    expect(parseSubdomainFromHost("clothing.localhost:3000", ROOT_DOMAIN)).toBe("clothing");
    expect(parseSubdomainFromHost("clothing.shop.com:8080", ROOT_DOMAIN)).toBe("clothing");
  });

  it("is case-insensitive", () => {
    expect(parseSubdomainFromHost("Clothing.Shop.Com", ROOT_DOMAIN)).toBe("clothing");
  });

  it("takes only the first label for a multi-level subdomain", () => {
    expect(parseSubdomainFromHost("clothing.staging.shop.com", ROOT_DOMAIN)).toBe("clothing");
  });
});

describe("isReservedSubdomain", () => {
  it("flags known reserved names", () => {
    expect(isReservedSubdomain("admin")).toBe(true);
    expect(isReservedSubdomain("www")).toBe(true);
    expect(isReservedSubdomain("api")).toBe(true);
  });

  it("does not flag an ordinary tenant name", () => {
    expect(isReservedSubdomain("clothing")).toBe(false);
  });
});

describe("SUBDOMAIN_PATTERN", () => {
  it("accepts a plain lowercase alphanumeric label", () => {
    expect(SUBDOMAIN_PATTERN.test("clothing123")).toBe(true);
  });

  it("accepts internal hyphens", () => {
    expect(SUBDOMAIN_PATTERN.test("my-shop")).toBe(true);
  });

  it("rejects a leading or trailing hyphen", () => {
    expect(SUBDOMAIN_PATTERN.test("-shop")).toBe(false);
    expect(SUBDOMAIN_PATTERN.test("shop-")).toBe(false);
  });

  it("rejects uppercase letters", () => {
    expect(SUBDOMAIN_PATTERN.test("Shop")).toBe(false);
  });

  it("rejects an empty string", () => {
    expect(SUBDOMAIN_PATTERN.test("")).toBe(false);
  });

  it("rejects a dot (no nested subdomains via signup)", () => {
    expect(SUBDOMAIN_PATTERN.test("my.shop")).toBe(false);
  });
});
