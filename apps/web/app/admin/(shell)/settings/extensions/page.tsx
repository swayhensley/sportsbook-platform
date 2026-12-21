export default function ExtensionsSettingsPage() {
  return (
    <section className="space-y-6">
      <div>
        <p className="text-xs font-semibold uppercase tracking-[0.18em] text-slate-400">Settings</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-slate-900">Extensions</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-500">
          Manage optional integrations and operational modules. These controls are placeholders until provider adapters are wired.
        </p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {[
          ["Sportsbook feed", "Configured by API env", "Enabled"],
          ["Casino providers", "Catalog and launch adapters", "Draft"],
          ["Payments", "M-Pesa and withdrawal methods", "Draft"],
        ].map(([title, description, status]) => (
          <article key={title} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="font-semibold text-slate-900">{title}</h2>
                <p className="mt-2 text-sm text-slate-500">{description}</p>
              </div>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-600">{status}</span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

