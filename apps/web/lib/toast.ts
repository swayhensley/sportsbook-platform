export function showToast(message: string, type: "success" | "error" | "info" = "info") {
  if (typeof window === "undefined") return;

  const container = document.getElementById("toast-container") || (() => {
    const el = document.createElement("div");
    el.id = "toast-container";
    el.className = "fixed top-5 left-1/2 -translate-x-1/2 z-50 flex flex-col gap-2 pointer-events-none";
    document.body.appendChild(el);
    return el;
  })();

  const toast = document.createElement("div");
  toast.className = `px-4 py-3 rounded-lg shadow-lg text-[13px] font-semibold flex items-center gap-2 transition-all duration-300 transform translate-y-2 opacity-0 bg-white border border-[#E8ECF0] text-[#0D1117] pointer-events-auto max-w-sm`;
  
  if (type === "error") {
    toast.className += " border-red-100 bg-red-50/90 text-red-800";
  } else if (type === "success") {
    toast.className += " border-green-100 bg-green-50/90 text-green-800";
  }

  toast.textContent = message;
  container.appendChild(toast);

  // Trigger animation frame
  requestAnimationFrame(() => {
    toast.classList.remove("translate-y-2", "opacity-0");
  });

  setTimeout(() => {
    toast.classList.add("translate-y-2", "opacity-0");
    toast.addEventListener("transitionend", () => {
      toast.remove();
    });
  }, 3000);
}
