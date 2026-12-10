import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import {
  getQuizProgressMilestone,
  resetTrackedQuizProgressForTests,
  trackCustomMetaEvent,
  trackMetaEvent,
  trackQuizStepCompletion,
  trackThankYouLeadConversion,
} from "../lib/meta-pixel";

function createMockWindow() {
  const fbq = vi.fn();
  const store = new Map<string, string>();
  const mockStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => {
      store.set(k, v);
    },
    removeItem: (k: string) => {
      store.delete(k);
    },
  };
  vi.stubGlobal("window", { fbq, sessionStorage: mockStorage });
  vi.stubGlobal("sessionStorage", mockStorage);
  return { fbq, store };
}

describe("Meta Pixel quiz funnel tracking", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetTrackedQuizProgressForTests();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("maps 12 quiz steps to Start, 10%, 30%, 50%, 75%, and Complete milestones", () => {
    const milestones = Array.from({ length: 12 }, (_, idx) =>
      getQuizProgressMilestone(idx, 12),
    );

    expect(milestones[0]).toEqual({ buttonsClicked: 1, progressPct: 8, milestoneEvent: "QuizStart" });
    expect(milestones[1]).toEqual({ buttonsClicked: 2, progressPct: 17, milestoneEvent: "QuizProgress_10" });
    expect(milestones[2]).toEqual({ buttonsClicked: 3, progressPct: 25, milestoneEvent: null });
    expect(milestones[3]).toEqual({ buttonsClicked: 4, progressPct: 33, milestoneEvent: "QuizProgress_30" });
    expect(milestones[4]).toEqual({ buttonsClicked: 5, progressPct: 42, milestoneEvent: null });
    expect(milestones[5]).toEqual({ buttonsClicked: 6, progressPct: 50, milestoneEvent: "QuizProgress_50" });
    expect(milestones[6]).toEqual({ buttonsClicked: 7, progressPct: 58, milestoneEvent: null });
    expect(milestones[7]).toEqual({ buttonsClicked: 8, progressPct: 67, milestoneEvent: null });
    expect(milestones[8]).toEqual({ buttonsClicked: 9, progressPct: 75, milestoneEvent: "QuizProgress_75" });
    expect(milestones[9]).toEqual({ buttonsClicked: 10, progressPct: 83, milestoneEvent: null });
    expect(milestones[10]).toEqual({ buttonsClicked: 11, progressPct: 92, milestoneEvent: null });
    expect(milestones[11]).toEqual({ buttonsClicked: 12, progressPct: 100, milestoneEvent: "QuizComplete" });
  });

  it("uses fbq('trackCustom', ...) for custom events and fbq('track', ...) for standard events", () => {
    const { fbq } = createMockWindow();

    trackMetaEvent("ViewContent", { content_id: "first_time" });
    trackCustomMetaEvent("QuizStart", { step_number: 1 });

    expect(fbq).toHaveBeenNthCalledWith(1, "track", "ViewContent", { content_id: "first_time" });
    expect(fbq).toHaveBeenNthCalledWith(2, "trackCustom", "QuizStart", { step_number: 1 });
  });

  it("tracks each step once with distinct step_number/buttons_clicked and deduplicates back-navigation", () => {
    const { fbq } = createMockWindow();

    // Step 1 (Start)
    trackQuizStepCompletion(0, 12, { key: "first_time", title: "First time?" });
    // Repeating Step 1 (e.g., user went Back and re-clicked) does NOT double-fire
    const duplicate = trackQuizStepCompletion(0, 12, { key: "first_time", title: "First time?" });
    expect(duplicate).toBeNull();

    // Step 2 (10% / 2 buttons clicked)
    trackQuizStepCompletion(1, 12, { key: "protection_for", title: "Who for?" });

    // Step 4 (30% / 4 buttons clicked)
    trackQuizStepCompletion(3, 12, { key: "alarm", title: "Alarm?" });

    // Step 6 (50% / 6 buttons clicked)
    trackQuizStepCompletion(5, 12, { key: "fall_worry", title: "Fall worry?" });

    // Step 9 (75% / postcode)
    trackQuizStepCompletion(8, 12, { key: "form_postcode", title: "Postcode" });

    // Step 12 (phone submit before redirect to /thank-you) fires QuizStep 12,
    // leaving Lead + QuizComplete for /thank-you arrival
    trackQuizStepCompletion(11, 12, { key: "form_phone", title: "Phone" });

    const customEvents = fbq.mock.calls.map((c) => [c[0], c[1], c[2]?.buttons_clicked]);
    expect(customEvents).toEqual([
      ["trackCustom", "QuizStep", 1],
      ["trackCustom", "QuizStart", 1],
      ["trackCustom", "QuizStep", 2],
      ["trackCustom", "QuizProgress_10", 2],
      ["trackCustom", "QuizStep", 4],
      ["trackCustom", "QuizProgress_30", 4],
      ["trackCustom", "QuizStep", 6],
      ["trackCustom", "QuizProgress_50", 6],
      ["trackCustom", "QuizStep", 9],
      ["trackCustom", "QuizProgress_75", 9],
      ["trackCustom", "QuizStep", 12],
    ]);
    // Standard Lead must NOT fire on quiz clicks before /thank-you
    expect(fbq.mock.calls.some((c) => c[1] === "Lead")).toBe(false);
  });

  it("fires Lead and QuizComplete exactly once per submission on /thank-you", () => {
    const { fbq } = createMockWindow();

    const first = trackThankYouLeadConversion("lead_abc123", 12);
    const second = trackThankYouLeadConversion("lead_abc123", 12);

    expect(first).toBe(true);
    expect(second).toBe(false);
    expect(fbq).toHaveBeenCalledTimes(2);
    expect(fbq).toHaveBeenNthCalledWith(
      1,
      "track",
      "Lead",
      {
        content_name: "Free Home Protection Audit",
        content_category: "quiz_complete",
        buttons_clicked: 12,
        progress_pct: 100,
      },
      { eventID: "lead_abc123" },
    );
    expect(fbq).toHaveBeenNthCalledWith(2, "trackCustom", "QuizComplete", {
      buttons_clicked: 12,
      progress_pct: 100,
      milestone: "100%",
    });
  });
});
