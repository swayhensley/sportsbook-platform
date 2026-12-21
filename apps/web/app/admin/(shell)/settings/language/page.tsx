export default function LanguageSettingsPage() {
  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Settings</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">Language Settings</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Configure supported languages, default locale, and translation coverage for the admin and player-facing app.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        {[
          ["Default language", "English"],
          ["Supported locales", "en-KE"],
          ["Translation status", "Ready for setup"],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-slate-400">{label}</p>
            <p className="mt-3 text-xl font-semibold text-slate-900">{value}</p>
          </div>
        ))}
      </div>

      <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
        <h2 className="text-lg font-semibold text-slate-900">Locale controls</h2>
        <div className="mt-4 grid gap-4 md:grid-cols-2">
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Default locale</span>
            <select className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <option>English (Kenya)</option>
            </select>
          </label>
          <label className="block">
            <span className="text-sm font-medium text-slate-700">Fallback locale</span>
            <select className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
              <option>English</option>
            </select>
          </label>
        </div>
      </div>
    </section>
  );
}

