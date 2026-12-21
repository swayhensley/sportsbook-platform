"use client";

import { useState } from "react";
import Link from "next/link";
import PageShell from "@/components/layout/PageShell";
import { ROUTES } from "@/lib/constants";
import { ArrowLeft, Bell, Trash2, CheckSquare, Clock, ArrowDownLeft, ArrowUpRight, Award } from "lucide-react";

type Notification = {
  id: string;
  type: "BET" | "TRANSACTION" | "PROMO";
  title: string;
  body: string;
  createdAt: string;
  isRead: boolean;
};

export default function NotificationsPage() {
  const [activeTab, setActiveTab] = useState<"all" | "bets" | "transactions" | "promos">("all");
  
  // Mock notification list
  const [notifications, setNotifications] = useState<Notification[]>([
    {
      id: "n1",
      type: "BET",
      title: "Bet Slip #849301 settled as WON",
      body: "Congratulations! Your multi-bet slip was successfully settled. KES 2,450.00 has been credited to your wallet balance.",
      createdAt: "Today, 14:32",
      isRead: false
    },
    {
      id: "n2",
      type: "TRANSACTION",
      title: "M-Pesa Deposit of KES 500 confirmed",
      body: "Your deposit of KES 500.00 via M-Pesa phone 072***890 has been completed successfully. Ref: MP-1049281.",
      createdAt: "Today, 11:15",
      isRead: false
    },
    {
      id: "n3",
      type: "PROMO",
      title: "Sportsbook Platform Special Promo: Double your Deposit",
      body: "Claim a 100% weekend deposit bonus matching up to KES 10,000. Promo ends tonight. Spin the lucky wheel or claim in wallet tab.",
      createdAt: "Yesterday, 09:00",
      isRead: true
    },
    {
      id: "n4",
      type: "BET",
      title: "Bet Slip #839218 settled as LOST",
      body: "Your sports slip did not win this time. Try again or check out cashout settings for active tickets.",
      createdAt: "June 14, 18:45",
      isRead: true
    },
    {
      id: "n5",
      type: "TRANSACTION",
      title: "Withdrawal of KES 1,000 processed",
      body: "Your payout request for KES 1,000.00 to registered phone 072***890 has been disbursed successfully. Ref: WD-9482710.",
      createdAt: "June 13, 15:20",
      isRead: true
    }
  ]);

  // Read toggle helper
  const handleToggleRead = (id: string) => {
    setNotifications((prev) =>
      prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
    );
  };

  // Mark all as read helper
  const handleMarkAllRead = () => {
    setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
  };

  // Clear all helper
  const handleClearAll = () => {
    setNotifications([]);
  };

  // Filters
  const filteredNotifications = notifications.filter((n) => {
    if (activeTab === "all") return true;
    if (activeTab === "bets" && n.type === "BET") return true;
    if (activeTab === "transactions" && n.type === "TRANSACTION") return true;
    if (activeTab === "promos" && n.type === "PROMO") return true;
    return false;
  });

  const getNotificationIcon = (type: "BET" | "TRANSACTION" | "PROMO") => {
    switch (type) {
      case "BET":
        return (
          <div className="w-8 h-8 rounded-lg bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 flex items-center justify-center shrink-0">
            <Award size={16} />
          </div>
        );
      case "TRANSACTION":
        return (
          <div className="w-8 h-8 rounded-lg bg-[#0255F8]/10 border border-[#0255F8]/20 text-[#0255F8] flex items-center justify-center shrink-0">
            <ArrowDownLeft size={16} />
          </div>
        );
      case "PROMO":
        return (
          <div className="w-8 h-8 rounded-lg bg-[#F26522]/10 border border-[#F26522]/20 text-[#F26522] flex items-center justify-center shrink-0">
            <Bell size={16} />
          </div>
        );
    }
  };

  return (
    <PageShell>
      <div className="min-h-[calc(100dvh-112px)] bg-[#080F1D] text-white -mx-0 -my-0 sm:-mx-6 sm:-my-6 sm:p-6 p-4 space-y-6">
        <div className="max-w-md mx-auto space-y-6">
          
          {/* Header navigation bar */}
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Link
                href={ROUTES.ACCOUNT}
                className="p-2 rounded-lg text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
              >
                <ArrowLeft size={16} />
              </Link>
              <div className="flex flex-col">
                <h1 className="text-base font-heading font-bold text-white leading-tight">Notification Center</h1>
                <span className="text-[10px] text-slate-400 font-medium leading-none mt-0.5">Stay updated on your account</span>
              </div>
            </div>

            {/* Clear/Mark Read buttons */}
            {notifications.length > 0 && (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handleMarkAllRead}
                  className="p-2 text-slate-400 hover:text-[#F26522] transition-colors"
                  title="Mark all as read"
                >
                  <CheckSquare size={16} />
                </button>
                <button
                  type="button"
                  onClick={handleClearAll}
                  className="p-2 text-slate-400 hover:text-red-500 transition-colors"
                  title="Clear all notifications"
                >
                  <Trash2 size={16} />
                </button>
              </div>
            )}
          </div>

          {/* Tab Filter Switcher */}
          <div className="flex bg-[#0A101A] p-1 rounded-xl border border-white/5 overflow-x-auto whitespace-nowrap scrollbar-none">
            {(["all", "bets", "transactions", "promos"] as const).map((tab) => {
              const unreadCount = notifications.filter((n) => {
                if (tab === "all") return !n.isRead;
                return n.type === tab.toUpperCase().slice(0, -1) && !n.isRead; // singular type match
              }).length;

              return (
                <button
                  key={tab}
                  onClick={() => setActiveTab(tab)}
                  className={`flex-1 py-2 px-4 rounded-lg font-semibold text-xs transition-all relative capitalize ${
                    activeTab === tab
                      ? "bg-[#0D1622] text-[#F26522] shadow-sm font-bold border border-white/5"
                      : "text-slate-400 hover:text-white"
                  }`}
                >
                  {tab}
                  {unreadCount > 0 && (
                    <span className="ml-1 px-1.5 py-0.5 rounded-full bg-red-500 text-[8px] font-bold text-white leading-none">
                      {unreadCount}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Notifications List corridor */}
          {filteredNotifications.length === 0 ? (
            <div className="bg-[#0D1622] rounded-2xl border border-white/5 p-8 text-center space-y-3 shadow-md">
              <div className="w-12 h-12 rounded-full bg-white/5 flex items-center justify-center mx-auto text-slate-400">
                <Bell size={20} />
              </div>
              <p className="text-xs font-semibold text-white">No notifications found</p>
              <p className="text-[10px] text-slate-400 max-w-xs mx-auto">
                {activeTab === "all"
                  ? "You don't have any notifications at the moment."
                  : `You don't have any ${activeTab} notifications in this tab.`}
              </p>
            </div>
          ) : (
            <div className="space-y-3.5">
              {filteredNotifications.map((notif) => (
                <div
                  key={notif.id}
                  onClick={() => handleToggleRead(notif.id)}
                  className={`bg-[#0D1622] rounded-2xl border border-white/5 p-4 flex items-start gap-3.5 hover:bg-white/5 transition-all shadow-md cursor-pointer relative overflow-hidden ${
                    notif.isRead ? "opacity-75" : ""
                  }`}
                >
                  {/* Unread dot indicator */}
                  {!notif.isRead && (
                    <span className="absolute right-3.5 top-3.5 w-2 h-2 rounded-full bg-red-500" />
                  )}

                  {getNotificationIcon(notif.type)}

                  <div className="space-y-1.5 flex-1">
                    <div className="flex items-start justify-between gap-4">
                      <span className="block text-xs font-heading font-bold text-white leading-tight">
                        {notif.title}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-400 leading-normal">{notif.body}</p>
                    <div className="flex items-center gap-1 text-[8px] text-slate-500 font-medium">
                      <Clock size={10} />
                      <span>{notif.createdAt}</span>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}

        </div>
      </div>
    </PageShell>
  );
}
