/**
 * Meta Pixel event tracking utilities.
 *
 * The base pixel (fbevents.js) is loaded in app/layout.tsx via next/script with
 * `fbq('set', 'autoConfig', false, PIXEL_ID)` so Meta does not auto-classify
 * quiz button clicks as form Submit events. All funnel milestones and Lead
 * conversions are fired explicitly from here.
 */

type FbqFunction = (...args: unknown[]) => void;

export type QuizMilestoneEvent =
  | "QuizStart"
  | "QuizProgress_10"
  | "QuizProgress_30"
  | "QuizProgress_50"
  | "QuizProgress_75"
  | "QuizComplete";

export interface QuizMilestoneInfo {
  buttonsClicked: number;
  progressPct: number;
  milestoneEvent: QuizMilestoneEvent | null;
}

export interface ThankYouLeadState {
  firstName: string;
  lastName: string;
  phone: string;
  email: string;
  postcode: string;
  contactMethod: "phone" | "email";
  leadEventId: string;
  pendingConversion: boolean;
}

const STEP_STORAGE_KEY = "g1st_tracked_steps";
const THANK_YOU_STORAGE_KEY = "g1st_thank_you_state";
const trackedStepsInMemory = new Set<number>();
const trackedLeadEventsInMemory = new Set<string>();

function getFbq(): FbqFunction | undefined {
  if (typeof window === "undefined") return undefined;
  return (window as unknown as { fbq?: FbqFunction }).fbq;
}

/**
 * Fire a Meta Pixel standard event (PageView, ViewContent, Lead, etc.).
 */
export function trackMetaEvent(
  eventName: string,
  payload?: Record<string, unknown>,
  options?: { eventID?: string },
): void {
  const fbq = getFbq();
  if (!fbq) return;
  if (payload && options?.eventID) {
    fbq("track", eventName, payload, { eventID: options.eventID });
  } else if (payload) {
    fbq("track", eventName, payload);
  } else if (options?.eventID) {
    fbq("track", eventName, {}, { eventID: options.eventID });
  } else {
    fbq("track", eventName);
  }
}

/**
 * Fire a Meta Pixel custom funnel event (QuizStart, QuizStep, QuizProgress_*, QuizComplete).
 */
export function trackCustomMetaEvent(
  eventName: string,
  payload?: Record<string, unknown>,
): void {
  const fbq = getFbq();
  if (!fbq) return;
  if (payload) {
    fbq("trackCustom", eventName, payload);
  } else {
    fbq("trackCustom", eventName);
  }
}

/**
 * Map a completed 0-based quiz step index to button count, completion percentage,
 * and named Meta funnel milestone (Start, 10%, 30%, 50%, 75%, Complete).
 */
export function getQuizProgressMilestone(
  stepIndex: number,
  totalSteps: number,
): QuizMilestoneInfo {
  const safeTotal = Math.max(1, totalSteps);
  const buttonsClicked = Math.max(1, Math.min(safeTotal, stepIndex + 1));
  const progressPct = Math.round((buttonsClicked / safeTotal) * 100);

  let milestoneEvent: QuizMilestoneEvent | null = null;
  if (buttonsClicked === 1) {
    milestoneEvent = "QuizStart";
  } else if (buttonsClicked === safeTotal) {
    milestoneEvent = "QuizComplete";
  } else {
    // Check highest percentage milestone crossed at this exact step so each
    // milestone fires once at the first step reaching >= 10%, 30%, 50%, 75%.
    const prevPct = Math.round(((buttonsClicked - 1) / safeTotal) * 100);
    if (prevPct < 75 && progressPct >= 75) {
      milestoneEvent = "QuizProgress_75";
    } else if (prevPct < 50 && progressPct >= 50) {
      milestoneEvent = "QuizProgress_50";
    } else if (prevPct < 30 && progressPct >= 30) {
      milestoneEvent = "QuizProgress_30";
    } else if (prevPct < 10 && progressPct >= 10) {
      milestoneEvent = "QuizProgress_10";
    }
  }

  return { buttonsClicked, progressPct, milestoneEvent };
}

function readTrackedStepSet(): Set<number> {
  const set = new Set(trackedStepsInMemory);
  if (typeof window === "undefined") return set;
  try {
    const raw = sessionStorage.getItem(STEP_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === "number") set.add(item);
        }
      }
    }
  } catch {
    // Ignore unavailable sessionStorage
  }
  return set;
}

function persistTrackedStep(stepIndex: number): void {
  trackedStepsInMemory.add(stepIndex);
  if (typeof window === "undefined") return;
  try {
    const current = readTrackedStepSet();
    current.add(stepIndex);
    sessionStorage.setItem(STEP_STORAGE_KEY, JSON.stringify(Array.from(current)));
  } catch {
    // Ignore unavailable sessionStorage
  }
}

export function resetTrackedQuizProgressForTests(): void {
  trackedStepsInMemory.clear();
  trackedLeadEventsInMemory.clear();
  if (typeof window !== "undefined") {
    try {
      sessionStorage.removeItem(STEP_STORAGE_KEY);
      sessionStorage.removeItem(THANK_YOU_STORAGE_KEY);
    } catch {
      // Ignore
    }
  }
}

/**
 * Track a distinct quiz button/step interaction (deduplicated per step per session).
 * Fires `QuizStep` with exact button/step metadata plus any crossed percentage milestone.
 * Note: final `Lead` + `QuizComplete` conversions fire on `/thank-you` arrival.
 */
export function trackQuizStepCompletion(
  stepIndex: number,
  totalSteps: number,
  step: { key: string; title: string },
): QuizMilestoneInfo | null {
  const alreadyTracked = readTrackedStepSet();
  if (alreadyTracked.has(stepIndex)) {
    return null;
  }
  persistTrackedStep(stepIndex);

  const info = getQuizProgressMilestone(stepIndex, totalSteps);
  trackCustomMetaEvent("QuizStep", {
    step_number: info.buttonsClicked,
    step_key: step.key,
    step_title: step.title,
    buttons_clicked: info.buttonsClicked,
    progress_pct: info.progressPct,
    total_steps: totalSteps,
  });

  if (info.milestoneEvent && info.milestoneEvent !== "QuizComplete") {
    trackCustomMetaEvent(info.milestoneEvent, {
      step_number: info.buttonsClicked,
      step_key: step.key,
      buttons_clicked: info.buttonsClicked,
      progress_pct: info.progressPct,
      milestone:
        info.milestoneEvent === "QuizStart"
          ? "start"
          : `${info.milestoneEvent.replace("QuizProgress_", "")}%`,
    });
  }

  return info;
}

export function generateLeadEventId(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `lead_${crypto.randomUUID()}`;
  }
  return `lead_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`;
}

export function saveThankYouLeadState(lead: Omit<ThankYouLeadState, "leadEventId" | "pendingConversion">): ThankYouLeadState {
  const state: ThankYouLeadState = {
    ...lead,
    leadEventId: generateLeadEventId(),
    pendingConversion: true,
  };
  if (typeof window !== "undefined") {
    try {
      sessionStorage.setItem(THANK_YOU_STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Ignore unavailable sessionStorage
    }
  }
  return state;
}

export function readThankYouLeadState(): ThankYouLeadState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = sessionStorage.getItem(THANK_YOU_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ThankYouLeadState> | null;
    if (!parsed || typeof parsed.firstName !== "string" || typeof parsed.email !== "string") {
      return null;
    }
    return {
      firstName: parsed.firstName,
      lastName: typeof parsed.lastName === "string" ? parsed.lastName : "",
      phone: typeof parsed.phone === "string" ? parsed.phone : "",
      email: parsed.email,
      postcode: typeof parsed.postcode === "string" ? parsed.postcode : "",
      contactMethod: parsed.contactMethod === "email" ? "email" : "phone",
      leadEventId: typeof parsed.leadEventId === "string" ? parsed.leadEventId : generateLeadEventId(),
      pendingConversion: parsed.pendingConversion === true,
    };
  } catch {
    return null;
  }
}

export function markThankYouLeadTracked(): void {
  if (typeof window === "undefined") return;
  try {
    const current = readThankYouLeadState();
    if (!current) return;
    current.pendingConversion = false;
    sessionStorage.setItem(THANK_YOU_STORAGE_KEY, JSON.stringify(current));
  } catch {
    // Ignore
  }
}

/**
 * Fire the full Lead + QuizComplete events on the `/thank-you` page, deduplicated
 * by `leadEventId` so page reloads or React StrictMode remounts never double-count.
 */
export function trackThankYouLeadConversion(
  leadEventId: string,
  totalSteps: number,
): boolean {
  if (trackedLeadEventsInMemory.has(leadEventId)) {
    return false;
  }
  trackedLeadEventsInMemory.add(leadEventId);
  markThankYouLeadTracked();

  trackMetaEvent(
    "Lead",
    {
      content_name: "Free Home Protection Audit",
      content_category: "quiz_complete",
      buttons_clicked: totalSteps,
      progress_pct: 100,
    },
    { eventID: leadEventId },
  );

  trackCustomMetaEvent("QuizComplete", {
    buttons_clicked: totalSteps,
    progress_pct: 100,
    milestone: "100%",
  });

  return true;
}
