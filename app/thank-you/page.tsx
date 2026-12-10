"use client";

import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import QuizHeader from "@/components/quiz/header";
import QuizCard from "@/components/quiz/card";
import ThankYou from "@/components/quiz/thank-you";
import CallScreen from "@/components/quiz/call-screen";
import { TOTAL_STEPS } from "@/lib/quiz-data";
import {
  readThankYouLeadState,
  trackMetaEvent,
  trackThankYouLeadConversion,
  type ThankYouLeadState,
} from "@/lib/meta-pixel";

function ThankYouFallback() {
  return (
    <div className="flex flex-col font-sans text-[#212529] bg-[#fafafa] min-h-screen w-full">
      <QuizHeader />
      <div className="flex-1 flex items-center justify-center">
        <div className="flex flex-col items-center space-y-3">
          <div className="w-8 h-8 border-2 border-gray-300 border-t-[#26472b] rounded-full animate-spin" />
          <p className="text-gray-500 text-sm">Loading…</p>
        </div>
      </div>
    </div>
  );
}

function ThankYouContent() {
  const router = useRouter();
  const [lead, setLead] = useState<ThankYouLeadState | null>(null);
  const [showCallScreen, setShowCallScreen] = useState(false);
  const pageViewFiredRef = useRef(false);

  useEffect(() => {
    const stored = readThankYouLeadState();
    if (!stored) {
      router.replace("/");
      return;
    }

    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLead(stored);

    if (!pageViewFiredRef.current) {
      pageViewFiredRef.current = true;
      // Record /thank-you URL PageView after Next.js client-side navigation.
      trackMetaEvent("PageView");
    }

    if (stored.pendingConversion) {
      trackThankYouLeadConversion(stored.leadEventId, TOTAL_STEPS);
    }
  }, [router]);

  const handleProceedToCall = useCallback(() => {
    setShowCallScreen(true);
  }, []);

  if (!lead) {
    return <ThankYouFallback />;
  }

  return (
    <div className="flex flex-col font-sans text-[#212529] space-y-4 sm:space-y-6 md:space-y-10 bg-[#fafafa] min-h-screen w-full">
      <QuizHeader />
      <div className="flex-1 flex flex-col items-center justify-between w-full space-y-4 sm:space-y-6 md:space-y-10 bg-[#fafafa]">
        <div className="w-full">
          <section className="lead-steps bg-[#fafafa] p-4" id="contactForm">
            <div className="flex flex-col">
              <QuizCard pct={100} isDone currentStep={TOTAL_STEPS} totalSteps={TOTAL_STEPS}>
                {showCallScreen ? (
                  <CallScreen
                    firstName={lead.firstName}
                    lastName={lead.lastName}
                    phone={lead.phone}
                    email={lead.email}
                  />
                ) : (
                  <ThankYou
                    firstName={lead.firstName}
                    lastName={lead.lastName}
                    phone={lead.phone}
                    email={lead.email}
                    onProceedToCall={handleProceedToCall}
                  />
                )}
              </QuizCard>
            </div>
          </section>
        </div>

        <div className="w-full bg-white py-6 sm:py-8 px-4">
          <div className="max-w-[900px] mx-auto text-center text-gray-500 text-xs leading-relaxed space-y-2">
            <p>&copy; 2026 Home 1st Group Ltd. All rights reserved.</p>
            <p>The home audit and quotation are free, with no obligation to proceed. What we recommend depends on your property, household and priorities.</p>
            <p>Safety technology is designed to help identify potential concerns, such as possible falls or unusual inactivity. No system can guarantee that every event will be detected or prevented, and this is not a medical diagnosis.</p>
            <p>All systems are subject to home audit and site suitability.</p>
            <p>
              <a href="https://guardian1st.io/privacy" target="_blank" rel="noopener noreferrer" className="text-[#26472b] underline hover:no-underline">Privacy Policy</a>
              {" | "}
              <a href="https://guardian1st.io/cookie-policy" target="_blank" rel="noopener noreferrer" className="text-[#26472b] underline hover:no-underline">Cookie Policy</a>
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ThankYouPage() {
  return (
    <Suspense fallback={<ThankYouFallback />}>
      <ThankYouContent />
    </Suspense>
  );
}
