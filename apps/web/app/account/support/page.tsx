"use client";

import { useState, useRef, useEffect } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import { ROUTES } from "@/lib/constants";
import { ArrowLeft, MessageSquare, Send, Phone, Mail, HelpCircle, ChevronDown, Check } from "lucide-react";

type FAQ = {
  question: string;
  answer: string;
};

type Message = {
  id: string;
  sender: "bot" | "user";
  text: string;
  time: string;
};

export default function SupportPage() {
  // FAQ expansion states
  const [expandedFaqIndex, setExpandedFaqIndex] = useState<number | null>(null);

  // FAQ mock list
  const faqs: FAQ[] = [
    {
      question: "How do I deposit KES via M-Pesa?",
      answer: "Click the 'Deposit' button, select or enter your amount (Min KES 100), enter your Safaricom phone number, and click 'Deposit'. A secure M-Pesa STK PIN prompt will appear on your phone screen. Enter your PIN to complete the transaction."
    },
    {
      question: "What are the deposit and withdrawal limits?",
      answer: "The minimum limit for both deposits and withdrawals is KES 100. The maximum transaction limit per single transaction is KES 150,000, in accordance with Safaricom M-Pesa guidelines."
    },
    {
      question: "Why is my withdrawal status pending?",
      answer: "Most withdrawals are processed instantly. If yours is pending, it might be due to Safaricom network delays or regulatory audits. If it exceeds 30 minutes, please contact live support with your Transaction ID."
    },
    {
      question: "How does the Cashout feature work?",
      answer: "Eligible active slips will display an orange 'Cashout' button under Bet History. The cashout offer is dynamically calculated based on current game events. Once clicked, the funds are instantly credited to your wallet balance."
    }
  ];

  // Chat Simulator states
  const [messages, setMessages] = useState<Message[]>([
    {
      id: "m1",
      sender: "bot",
      text: "👋 Hello! Welcome to Sportsbook Platform Support. How can we assist you today?",
      time: new Date().toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" })
    }
  ]);
  const [inputText, setInputText] = useState("");
  const [isTyping, setIsTyping] = useState(false);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll chat to bottom
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, isTyping]);

  const botResponses: Record<string, string> = {
    deposit: "To deposit: Go to Wallet > Deposit. Enter amount (KES 100-150k), key in your phone number, and submit. You will receive an M-Pesa push prompt. Let me know if you need help with a failed deposit reference!",
    withdraw: "Withdrawals are disbursed to the M-Pesa phone number registered to your account. Go to Wallet > Withdraw. Enter amount (Min KES 100) and request payout. Funds should arrive in 1-5 minutes.",
    cashout: "Cashout allows you to lock in profits or cut losses before games end. Go to Bet History > Open Bets. If eligible, your slip will show the cashout value. Press the button to confirm.",
    slow: "Slow transaction? Safaricom carrier channels occasionally experience queues. Please check if your M-Pesa balance was debited. If yes, share the MPESA Ref Code (e.g. SGF9...) here and our agents will manually sync it.",
    default: "Thanks for checking in! I've logged your request. You can also reach our live operations helpdesk directly via official WhatsApp at +254 712 345678."
  };

  const handleSendMessage = (textToSend: string) => {
    if (!textToSend.trim()) return;

    // 1. Add User Message
    const userMsg: Message = {
      id: `u-${Date.now()}`,
      sender: "user",
      text: textToSend,
      time: new Date().toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" })
    };

    setMessages((prev) => [...prev, userMsg]);
    setInputText("");
    setIsTyping(true);

    // 2. Determine bot reply
    let matchedKey = "default";
    const lower = textToSend.toLowerCase();
    if (lower.includes("deposit") || lower.includes("pay")) matchedKey = "deposit";
    else if (lower.includes("withdraw") || lower.includes("cash out") && lower.includes("money")) matchedKey = "withdraw";
    else if (lower.includes("cashout") || lower.includes("cash out")) matchedKey = "cashout";
    else if (lower.includes("slow") || lower.includes("delay") || lower.includes("pending")) matchedKey = "slow";

    // 3. Simulated typing delay
    setTimeout(() => {
      setIsTyping(false);
      const botMsg: Message = {
        id: `b-${Date.now()}`,
        sender: "bot",
        text: botResponses[matchedKey] || "Thanks for checking in! You can reach our live operations helpdesk directly via official WhatsApp at +254 712 345678.",
        time: new Date().toLocaleTimeString("en-KE", { hour: "2-digit", minute: "2-digit" })
      };
      setMessages((prev) => [...prev, botMsg]);
    }, 1200);
  };

  const toggleFaq = (index: number) => {
    setExpandedFaqIndex((prev) => (prev === index ? null : index));
  };

  return (
    <PageShell>
      <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] text-white -mx-0 -my-0 sm:-mx-6 sm:-my-6 sm:p-6 p-4 space-y-6">
        <div className="max-w-md mx-auto space-y-6">
          
          {/* Header navigation bar */}
          <div className="flex items-center gap-3">
            <Link
              href={ROUTES.ACCOUNT}
              className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
            >
              <ArrowLeft size={16} />
            </Link>
            <div className="flex flex-col">
              <h1 className="text-base font-heading font-bold text-white leading-tight">Live Support Hub</h1>
              <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Instant help and FAQ directories</span>
            </div>
          </div>

          {/* ── Chat Simulator Container ── */}
          <div className="bg-[#0D1622] rounded-2xl border border-white/5 overflow-hidden shadow-lg flex flex-col h-[380px]">
            {/* Chat Header */}
            <div className="p-3 bg-[#0A101A] border-b border-white/5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <div className="relative w-8 h-8 rounded-full bg-[#F26522]/10 border border-[#F26522]/20 flex items-center justify-center">
                  <span className="text-sm">🤖</span>
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#16A34A] border-2 border-[#0A101A]" />
                </div>
                <div>
                  <span className="block text-xs font-bold text-white">UndaBot Assistant</span>
                  <span className="block text-[8px] text-[#16A34A] font-semibold uppercase tracking-wider">Online & Active</span>
                </div>
              </div>
              <span className="text-[9px] font-bold text-slate-500 bg-white/5 px-2 py-0.5 rounded uppercase">
                AI SUPPORT
              </span>
            </div>

            {/* Message Feed Corridor */}
            <div className="flex-1 overflow-y-auto p-4 space-y-3 scrollbar-thin">
              {messages.map((msg) => {
                const isBot = msg.sender === "bot";
                return (
                  <div
                    key={msg.id}
                    className={`flex items-start gap-2.5 max-w-[85%] ${
                      isBot ? "mr-auto" : "ml-auto flex-row-reverse"
                    }`}
                  >
                    {isBot && (
                      <div className="w-6 h-6 rounded-full bg-white/5 flex items-center justify-center text-xs shrink-0 select-none">
                        🤖
                      </div>
                    )}
                    <div className="space-y-1">
                      <div
                        className={`p-3 rounded-2xl text-xs leading-relaxed ${
                          isBot
                            ? "bg-[#151E2E] text-slate-100 rounded-tl-none border border-white/5"
                            : "bg-[#F26522] text-white rounded-tr-none shadow-md shadow-[#F26522]/10"
                        }`}
                      >
                        {msg.text}
                      </div>
                      <span className="block text-[8px] text-slate-500 text-right px-1">
                        {msg.time}
                      </span>
                    </div>
                  </div>
                );
              })}

              {/* Bot Typing Indicator */}
              {isTyping && (
                <div className="flex items-center gap-2 max-w-[80%] mr-auto">
                  <div className="w-6 h-6 rounded-full bg-white/5 flex items-center justify-center text-xs shrink-0 select-none animate-pulse">
                    🤖
                  </div>
                  <div className="p-3 bg-[#151E2E] rounded-2xl rounded-tl-none border border-white/5 flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F26522] animate-bounce [animation-delay:-0.3s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F26522] animate-bounce [animation-delay:-0.15s]" />
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F26522] animate-bounce" />
                  </div>
                </div>
              )}
              <div ref={chatEndRef} />
            </div>

            {/* Quick Action Suggestion pills */}
            <div className="px-4 py-2 bg-[#0A101A]/30 flex gap-2 overflow-x-auto border-t border-white/5 whitespace-nowrap scrollbar-none">
              <button
                type="button"
                onClick={() => handleSendMessage("How do I deposit KES?")}
                className="py-1 px-2.5 rounded-full bg-white/5 hover:bg-white/10 text-[9px] font-semibold text-slate-300 transition-all border border-white/5"
              >
                💵 How to Deposit
              </button>
              <button
                type="button"
                onClick={() => handleSendMessage("My withdrawal status is pending")}
                className="py-1 px-2.5 rounded-full bg-white/5 hover:bg-white/10 text-[9px] font-semibold text-slate-300 transition-all border border-white/5"
              >
                🕒 Slow Withdrawal
              </button>
              <button
                type="button"
                onClick={() => handleSendMessage("How to cash out?")}
                className="py-1 px-2.5 rounded-full bg-white/5 hover:bg-white/10 text-[9px] font-semibold text-slate-300 transition-all border border-white/5"
              >
                📈 About Cashout
              </button>
            </div>

            {/* Message Input Footer */}
            <div className="p-3 bg-[#0A101A] border-t border-white/5 flex items-center gap-2">
              <input
                type="text"
                placeholder="Type your support question..."
                className="flex-1 py-2 px-3.5 bg-[#151E2E] rounded-xl border border-white/5 text-xs text-white placeholder-slate-500 focus:border-[#F26522] focus:ring-0 focus:outline-none"
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") handleSendMessage(inputText);
                }}
              />
              <button
                type="button"
                onClick={() => handleSendMessage(inputText)}
                className="p-2.5 rounded-xl bg-[#F26522] hover:bg-[#D4561C] text-white active:scale-95 transition-all shadow-md shrink-0"
              >
                <Send size={14} />
              </button>
            </div>
          </div>

          {/* ── FAQ Directory ── */}
          <div className="space-y-3">
            <h3 className="text-xs font-heading font-bold text-white uppercase tracking-wider px-1">
              Frequently Asked Questions
            </h3>

            <div className="bg-[#0D1622] rounded-2xl border border-white/5 overflow-hidden shadow-md divide-y divide-white/5">
              {faqs.map((faq, index) => {
                const isExpanded = expandedFaqIndex === index;
                return (
                  <div key={index} className="transition-all">
                    {/* FAQ Button Header */}
                    <button
                      type="button"
                      onClick={() => toggleFaq(index)}
                      className="w-full p-4 flex items-center justify-between text-left group hover:bg-white/5 transition-colors"
                    >
                      <span className="text-xs font-semibold text-white group-hover:text-[#F26522] transition-colors">
                        {faq.question}
                      </span>
                      <ChevronDown
                        size={16}
                        className={`text-slate-400 group-hover:text-[#F26522] transition-transform duration-200 ${
                          isExpanded ? "rotate-180" : ""
                        }`}
                      />
                    </button>
                    {/* FAQ expanded body */}
                    {isExpanded && (
                      <div className="px-4 pb-4 text-[10px] text-slate-400 leading-relaxed bg-[#0A101A]/30">
                        {faq.answer}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* ── Official Support Channels ── */}
          <div className="space-y-3">
            <h3 className="text-xs font-heading font-bold text-white uppercase tracking-wider px-1">
              Direct Contact Lines
            </h3>

            <div className="grid grid-cols-2 gap-3">
              {/* WhatsApp Support */}
              <a
                href="https://wa.me/254712345678"
                target="_blank"
                rel="noopener noreferrer"
                className="bg-[#0D1622] rounded-2xl border border-white/5 p-4 flex items-center gap-3 hover:bg-white/5 transition-colors shadow-md group"
              >
                <div className="w-8 h-8 rounded-lg bg-[#25D366]/10 border border-[#25D366]/20 flex items-center justify-center text-[#25D366]">
                  <MessageSquare size={16} />
                </div>
                <div className="space-y-0.5">
                  <span className="block text-xs font-semibold text-white group-hover:text-[#F26522] transition-colors">WhatsApp</span>
                  <span className="block text-[8px] text-[#25D366] font-bold uppercase tracking-wider">Chat Live</span>
                </div>
              </a>

              {/* Call Support Helpline */}
              <a
                href="tel:+254712345678"
                className="bg-[#0D1622] rounded-2xl border border-white/5 p-4 flex items-center gap-3 hover:bg-white/5 transition-colors shadow-md group"
              >
                <div className="w-8 h-8 rounded-lg bg-[#0255F8]/10 border border-[#0255F8]/20 flex items-center justify-center text-[#0255F8]">
                  <Phone size={16} />
                </div>
                <div className="space-y-0.5">
                  <span className="block text-xs font-semibold text-white group-hover:text-[#F26522] transition-colors">Helpline</span>
                  <span className="block text-[8px] text-slate-400 font-bold uppercase tracking-wider">+254712345</span>
                </div>
              </a>
            </div>
          </div>

        </div>
      </div>
    </PageShell>
  );
}
