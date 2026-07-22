import { describe, expect, it } from "vitest";
import { businessProfileSchema } from "./settings";

const baseProfile = { businessName: "Acme Traders", businessType: "PRODUCT" as const };

describe("businessProfileSchema — GSTIN", () => {
  it("accepts a valid 15-character GSTIN", () => {
    const result = businessProfileSchema.safeParse({ ...baseProfile, gstin: "29ABCDE1234F1Z5" });
    expect(result.success).toBe(true);
  });

  it("uppercases a lowercase GSTIN before validating", () => {
    const result = businessProfileSchema.safeParse({ ...baseProfile, gstin: "29abcde1234f1z5" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.gstin).toBe("29ABCDE1234F1Z5");
  });

  it("rejects a GSTIN with the wrong length", () => {
    const result = businessProfileSchema.safeParse({ ...baseProfile, gstin: "29ABCDE1234F1Z" });
    expect(result.success).toBe(false);
  });

  it("rejects a GSTIN missing the mandatory 'Z' checksum-position letter", () => {
    const result = businessProfileSchema.safeParse({ ...baseProfile, gstin: "29ABCDE1234F1A5" });
    expect(result.success).toBe(false);
  });

  it("treats a blank GSTIN as omitted, not invalid", () => {
    const result = businessProfileSchema.safeParse({ ...baseProfile, gstin: "" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.gstin).toBeUndefined();
  });
});

describe("businessProfileSchema — PAN", () => {
  it("accepts a valid 10-character PAN", () => {
    expect(businessProfileSchema.safeParse({ ...baseProfile, panNumber: "ABCDE1234F" }).success).toBe(true);
  });

  it("rejects a PAN with digits in the wrong positions", () => {
    expect(businessProfileSchema.safeParse({ ...baseProfile, panNumber: "1BCDE1234F" }).success).toBe(false);
  });
});

describe("businessProfileSchema — pincode and state code", () => {
  it("accepts a 6-digit pincode", () => {
    expect(businessProfileSchema.safeParse({ ...baseProfile, pincode: "400001" }).success).toBe(true);
  });

  it("rejects a 5-digit pincode", () => {
    expect(businessProfileSchema.safeParse({ ...baseProfile, pincode: "40001" }).success).toBe(false);
  });

  it("accepts a 2-digit GST state code", () => {
    expect(businessProfileSchema.safeParse({ ...baseProfile, stateCode: "27" }).success).toBe(true);
  });

  it("rejects a 1-digit state code", () => {
    expect(businessProfileSchema.safeParse({ ...baseProfile, stateCode: "7" }).success).toBe(false);
  });
});

describe("businessProfileSchema — currency", () => {
  it("defaults to INR when omitted", () => {
    const result = businessProfileSchema.safeParse(baseProfile);
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.currency).toBe("INR");
  });

  it("accepts any of the supported currency codes", () => {
    expect(businessProfileSchema.safeParse({ ...baseProfile, currency: "USD" }).success).toBe(true);
  });

  it("rejects an unsupported currency code", () => {
    expect(businessProfileSchema.safeParse({ ...baseProfile, currency: "JPY" }).success).toBe(false);
  });
});

describe("businessProfileSchema — logoUrl", () => {
  it("accepts a valid PNG data URI", () => {
    const result = businessProfileSchema.safeParse({
      ...baseProfile,
      logoUrl: "data:image/png;base64,aGVsbG8=",
    });
    expect(result.success).toBe(true);
  });

  it("maps an empty string to null (explicit logo removal)", () => {
    const result = businessProfileSchema.safeParse({ ...baseProfile, logoUrl: "" });
    expect(result.success).toBe(true);
    if (result.success) expect(result.data.logoUrl).toBeNull();
  });

  it("rejects a non-image data URI", () => {
    const result = businessProfileSchema.safeParse({
      ...baseProfile,
      logoUrl: "data:text/plain;base64,aGVsbG8=",
    });
    expect(result.success).toBe(false);
  });

  it("rejects a plain (non-data-URI) URL", () => {
    const result = businessProfileSchema.safeParse({ ...baseProfile, logoUrl: "https://example.com/logo.png" });
    expect(result.success).toBe(false);
  });
});

describe("businessProfileSchema — businessName", () => {
  it("requires at least 2 characters", () => {
    expect(businessProfileSchema.safeParse({ businessName: "A" }).success).toBe(false);
  });

  it("rejects a missing business name entirely", () => {
    expect(businessProfileSchema.safeParse({}).success).toBe(false);
  });
});
