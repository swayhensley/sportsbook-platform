"use client";

import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import { ArrowLeft, Shield, Landmark, AlertTriangle, ShieldCheck, HeartHandshake, PhoneCall } from "lucide-react";

export default function ResponsibleGamingPage() {
  return (
    <PageShell>
      <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] text-white -mx-0 -my-0 sm:-mx-6 sm:-my-6 sm:p-6 p-4 space-y-6">
        <div className="max-w-xl mx-auto space-y-6">
          
          {/* Header navigation bar */}
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            >
              <ArrowLeft size={16} />
            </Link>
            <div className="flex flex-col">
              <span className="text-[10px] text-slate-400 font-medium leading-none">Back to Home</span>
            </div>
          </div>

          {/* Logo & Policy Header */}
          <div className="flex flex-col items-center justify-center text-center space-y-3 pb-2">
            {/* White Sportsbook Platform Logo */}
            <svg width="135" height="32" viewBox="0 0 135 32" fill="none" xmlns="http://www.w3.org/2000/svg" className="h-8 w-auto">
              <path
                d="M16 6C16 6 13 10 13 14C13 18 16 22 16 22C16 22 10 20 9 14C8 8 16 6 16 6Z"
                fill="white"
              />
              <path
                d="M18 6V15C18 18.3137 20.6863 21 24 21C27.3137 21 30 18.3137 30 15V6H26.5V15C26.5 16.3807 25.3807 17.5 24 17.5C22.6193 17.5 21.5 16.3807 21.5 15V6H18Z"
                fill="white"
              />
              <text
                x="38"
                y="22"
                fill="white"
                fontFamily="var(--font-heading)"
                fontWeight="800"
                fontSize="15"
                letterSpacing="0.04em"
              >
                SPORTSBOOK PLATFORM
              </text>
            </svg>

            <h1 className="text-xs font-heading font-extrabold text-[#0255F8] tracking-widest uppercase mt-1">
              SPORTSBOOK PLATFORM - RESPONSIBLE GAMING POLICY
            </h1>
          </div>

          {/* Policy Document Content */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-5 space-y-6">
            
            {/* Intro */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[#F26522]">
                <HeartHandshake size={18} />
                <h2 className="text-sm font-heading font-bold text-white">1. Introduction</h2>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                At Sportsbook Platform, we are committed to promoting responsible gaming and ensuring the well-being of our users. Our gaming app is designed to provide entertainment and excitement while prioritizing the safety and health of our players.
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Even though studies suggest only a very small percentage of the adult population is concerned, we understand that gaming may unfortunately stop being a harmless entertainment and leisure option and start causing problems where the safety and/or well-being of our users and/or their families are placed at risk.
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                As a responsible gaming operator who believes in fostering a secure and responsible gaming environment, we offer strategies, advice, and account options to help our users manage their gaming experience and minimize any related potential harm.
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                By implementing these detailed measures, we aim to create a gaming environment that prioritizes safety, transparency, and the well-being of our users. An enjoyable user experience is at the forefront of our efforts.
              </p>
            </div>

            {/* Age Verification */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[#F26522]">
                <ShieldCheck size={18} />
                <h2 className="text-sm font-heading font-bold text-white">2. Age Verification</h2>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                In accordance with the relevant provisions of the Gaming Act and Gambling Regulatory Authority (GRA) directives, we strictly enforce a minimum age requirement of 18+ for using our gaming services. Users must be of legal gaming age in their jurisdiction to access and use our services. Our advertising campaigns also ensure that we do not attract minors to our gaming app.
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Age verification procedures are implemented during the account creation process to prevent underage individuals from participating. We leverage the KYC procedures already performed by Mobile Money operators, insofar as our company accepts deposits and registrations strictly via registered mobile money accounts.
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                We reserve the right to verify the age of our users at any moment and exclude from our services those for whom there are doubts over their real age. If a user is found to be underage, all his/her winnings will be forfeited and his/her account disabled immediately.
              </p>
            </div>

            {/* Responsible Gaming Information */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[#F26522]">
                <Landmark size={18} />
                <h2 className="text-sm font-heading font-bold text-white">3. Responsible Gaming Information</h2>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                To ensure a positive and enjoyable gaming experience while minimizing the risk of problematic behavior, we invite our users to always remember the following:
              </p>
              <ul className="space-y-1.5 pl-1">
                {[
                  "Bet sensibly and don't try to win back losses countless times.",
                  "Gaming should always remain a leisure activity and not be seen as a reliable source of income.",
                  "Be aware of the risks associated with gaming; only bet an amount that you can afford to lose.",
                  "Don't let gaming interfere with daily life activities and family responsibilities.",
                  "Establish affordable daily/weekly/monthly deposit levels and stick to them.",
                  "Never bet when under the influence of alcohol or any substance/circumstance that may impair your judgment.",
                  "Always make sure that you know the rules of the games you are playing.",
                  "Take regular breaks and always check your activity in your online account history."
                ].map((rule, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-[11px] text-slate-300">
                    <span className="text-[#F26522] mt-0.5 shrink-0">▷</span>
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </div>

            {/* Warning Signs */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[#F26522]">
                <AlertTriangle size={18} />
                <h2 className="text-sm font-heading font-bold text-white">4. Warning Signs</h2>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                If gaming feels like a burden but you can&apos;t stop, it&apos;s likely to indicate a problem. You should look out for the following signs, though there may be others:
              </p>
              <ul className="space-y-1.5 pl-1">
                {[
                  "You perceive gaming solely as a way of making money.",
                  "Gaming negatively affects your daily life and family responsibilities.",
                  "You are neglecting personal needs like food and sleep because of it.",
                  "You are betting more than you can afford.",
                  "You steal or borrow to try to rectify the results of your gaming.",
                  "You play because of frustration or other negative feelings.",
                  "You are trying to conceal your gaming or its consequences.",
                  "You have repeatedly failed in efforts to control your gaming.",
                  "Others say you have a gaming addiction."
                ].map((sign, idx) => (
                  <li key={idx} className="flex items-start gap-2 text-[11px] text-slate-300">
                    <span className="text-[#F26522] mt-0.5 shrink-0">▷</span>
                    <span>{sign}</span>
                  </li>
                ))}
              </ul>
              
              <div className="bg-[#080F1D] rounded-xl p-3 border border-white/5 space-y-1.5 mt-2">
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  If you recognize a few warning signs, we recommend seeking help. You can contact our Customer Support team by phone at <span className="text-[#0255F8] font-bold font-mono">+254711156430</span>.
                </p>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  If you would rather talk to independent specialists, we recommend the <strong>Fountain of Hope Treatment Centre</strong>. Call an experienced counselor at any time from 8 am to 5 pm (Monday through Saturday) on either of these numbers: <span className="text-white font-semibold font-mono">+254701149109</span> / <span className="text-white font-semibold font-mono">+254710434836</span>.
                </p>
              </div>
            </div>

            {/* Self-Exclusion */}
            <div className="space-y-2">
              <div className="flex items-center gap-2 text-[#F26522]">
                <Shield size={18} />
                <h2 className="text-sm font-heading font-bold text-white">5. Self-Exclusion</h2>
              </div>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                We understand the importance of self-control and the need for individuals to take breaks when necessary. To support this, we offer Self-Exclusion as part of our responsible gaming measures.
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Self-exclusion is a voluntary process that allows users to restrict access to their gaming account. During this period, users will be unable to log in, place bets, or engage in any gaming activities on our application.
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                To initiate self-exclusion, users can access the responsible gaming section of their account settings. They will be guided through the process and provided with the necessary information about the implications of self-exclusion. Self-exclusion should be considered a measure of last resort.
              </p>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                We encourage users who opt for self-exclusion to seek additional support. Please refer to independent counseling groups and treatment centers like the Fountain of Hope Treatment Centre to assist with recovery.
              </p>
            </div>

            {/* Conclusion & Support */}
            <div className="space-y-2 pt-2 border-t border-white/5">
              <h2 className="text-xs font-heading font-bold text-white">6. Help and Support Contact</h2>
              <p className="text-[11px] text-slate-300 leading-relaxed">
                Should you have any questions with regard to this policy or have any complaints with our app, please do not hesitate to contact our Customer Support team. We will make every effort to respond in a short delay.
              </p>
              
              <div className="bg-[#080F1D] rounded-xl p-3.5 border border-white/5 space-y-2 mt-3">
                <p className="text-[11px] text-amber-500 font-semibold leading-relaxed">
                  ⚠️ This is a real-money gambling app. Please gamble responsibly and only bet what you can afford.
                </p>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  For gambling addiction help and support, please contact the Sportsbook Platform Support Team at:
                </p>
                <div className="flex items-center gap-2 text-[#0255F8] font-mono font-bold text-xs">
                  <PhoneCall size={14} className="text-[#F26522]" />
                  <span>+254 711 156 430</span>
                </div>
                <p className="text-[10px] text-slate-400 leading-relaxed pt-1">
                  Sportsbook Platform operates under the regulation of the <strong>Gambling Regulatory Authority (GRA)</strong> of Kenya. Reach out to the relevant authorities at: <a href="https://gra.go.ke/" target="_blank" rel="noopener noreferrer" className="text-[#0255F8] underline hover:text-[#0255F8]/80">https://gra.go.ke/</a>
                </p>
              </div>
            </div>

          </div>

        </div>
      </div>
    </PageShell>
  );
}
