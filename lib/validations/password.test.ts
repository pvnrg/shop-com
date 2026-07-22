import { describe, expect, it } from "vitest";
import { passwordSchema } from "./password";

describe("passwordSchema", () => {
  it("accepts a password with a letter and a number at the minimum length", () => {
    expect(passwordSchema.safeParse("abcd1234").success).toBe(true);
  });

  it("rejects a password shorter than 8 characters", () => {
    const result = passwordSchema.safeParse("abc123");
    expect(result.success).toBe(false);
  });

  it("rejects a password longer than 72 characters", () => {
    const result = passwordSchema.safeParse("a1".repeat(40));
    expect(result.success).toBe(false);
  });

  it("rejects a letters-only password (no number)", () => {
    const result = passwordSchema.safeParse("abcdefgh");
    expect(result.success).toBe(false);
  });

  it("rejects a numbers-only password (no letter)", () => {
    const result = passwordSchema.safeParse("12345678");
    expect(result.success).toBe(false);
  });

  it("accepts a password with symbols mixed in", () => {
    expect(passwordSchema.safeParse("abc123!@#").success).toBe(true);
  });
});
