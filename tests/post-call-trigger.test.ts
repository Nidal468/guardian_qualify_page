import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { triggerPostCall } from "../lib/call/backend";

describe("landing page post-call trigger", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.AI_BACKEND = "http://localhost:4006";
    process.env.AI_BACKEND_KEY = "svc-key";
  });

  afterEach(() => {
    delete process.env.AI_BACKEND;
    delete process.env.AI_BACKEND_KEY;
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("triggerPostCall sends POST /api/conversations/:id/end with service token and lead details", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(
        JSON.stringify({
          action: "booked",
          bookedAppointment: { appointmentId: "appt-1" },
        }),
        { status: 200, headers: { "Content-Type": "application/json" } },
      ),
    );
    vi.stubGlobal("fetch", fetchMock);

    const res = await triggerPostCall("6b000000000000000000c010", {
      ghlContactId: "ghl-123",
      userDetails: {
        firstName: "Ada",
        lastName: "Lovelace",
        email: "ada@example.com",
        phone: "+447700900123",
      },
    });

    expect(res).toEqual({ triggered: true, action: "booked", appointmentId: "appt-1" });
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("http://localhost:4006/api/conversations/6b000000000000000000c010/end");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>).Authorization).toBe("Bearer svc-key");
    expect(JSON.parse(String(init.body))).toEqual({
      ghlContactId: "ghl-123",
      userDetails: {
        id: "ghl-123",
        name: "Ada Lovelace",
        email: "ada@example.com",
        phone: "+447700900123",
        role: "customer",
      },
    });
  });

  it("triggerPostCall fails open when backend returns non-OK or network error", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "boom" }), { status: 500 })),
    );

    const res = await triggerPostCall("6b000000000000000000c010");
    expect(res).toEqual({ triggered: false });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );
    const res2 = await triggerPostCall("6b000000000000000000c010");
    expect(res2).toEqual({ triggered: false });
  });
});
