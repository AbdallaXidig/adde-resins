import { describe, expect, it } from "vitest";
import { passwordProblem } from "@/lib/password-rules";

describe("password rules", () => {
  it("rejects weak passwords", () => {
    expect(passwordProblem("short1")).toMatch(/10/);
    expect(passwordProblem("onlyletterslong")).toMatch(/letters and numbers/);
    expect(passwordProblem("12345678901")).toMatch(/letters and numbers/);
    expect(passwordProblem("amina2026xyz", "amina@adde.so")).toMatch(/email/);
    expect(passwordProblem("Password123")).toMatch(/guess/);
  });
  it("accepts a reasonable password", () => {
    expect(passwordProblem("Myrrh-Harbour-77", "amina@adde.so")).toBeNull();
  });
});
