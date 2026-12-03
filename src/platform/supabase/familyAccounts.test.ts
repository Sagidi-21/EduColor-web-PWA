/**
 * Cliente cuentas casa (F4): activar / desactivar / eliminar vía manage-family.
 */
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const invoke = vi.fn();
  return {
    invoke,
    reset() {
      invoke.mockReset();
    },
  };
});

vi.mock("./client", () => ({
  isSupabaseConfigured: () => true,
  getSupabase: () => ({
    functions: { invoke: mocks.invoke },
    rpc: vi.fn(),
  }),
}));

import { removeFamilyAccount, setFamilyAccountActive } from "./familyAccounts";

describe("familyAccounts manage (F4)", () => {
  beforeEach(() => {
    mocks.reset();
  });

  it("setFamilyAccountActive(true) invoca activate", async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    const result = await setFamilyAccountActive("mem-1", true);
    expect(result.ok).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith("manage-family", {
      body: { action: "activate", membershipId: "mem-1" },
    });
  });

  it("setFamilyAccountActive(false) invoca deactivate", async () => {
    mocks.invoke.mockResolvedValue({ data: { ok: true }, error: null });
    const result = await setFamilyAccountActive("mem-2", false);
    expect(result.ok).toBe(true);
    expect(mocks.invoke).toHaveBeenCalledWith("manage-family", {
      body: { action: "deactivate", membershipId: "mem-2" },
    });
  });

  it("removeFamilyAccount invoca remove y propaga mensaje", async () => {
    mocks.invoke.mockResolvedValue({
      data: { ok: false, message: "No se pudo eliminar la cuenta casa.", detail: "x" },
      error: null,
    });
    const result = await removeFamilyAccount("mem-3");
    expect(result).toEqual({
      ok: false,
      message: "No se pudo eliminar la cuenta casa.",
      detail: "x",
    });
    expect(mocks.invoke).toHaveBeenCalledWith("manage-family", {
      body: { action: "remove", membershipId: "mem-3" },
    });
  });
});
