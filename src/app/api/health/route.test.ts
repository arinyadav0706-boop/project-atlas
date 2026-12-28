import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/shared/lib/health.repository", () => ({
  HealthRepository: { ping: vi.fn() },
}));

import { HealthRepository } from "@/shared/lib/health.repository";
import { GET } from "./route";

const ping = vi.mocked(HealthRepository.ping);

beforeEach(() => vi.resetAllMocks());

describe("GET /health", () => {
  it("is ok when the database answers", async () => {
    ping.mockResolvedValue();
    const res = await GET();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  // A liveness probe must see a dead database as unhealthy, never as a crash.
  it("is 503 when the database doesn't", async () => {
    ping.mockRejectedValue(new Error("connection refused"));
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "error" });
  });
});
