interface StubPageProps {
  title: string;
  phase: string;
  description: string;
}

export function StubPage({ title, phase, description }: StubPageProps) {
  return (
    <section className="bg-white rounded-xl border border-slate-200 p-6 max-w-2xl">
      <span className="inline-block text-xs font-semibold px-2.5 py-1 rounded-full bg-[#BDD7EE] text-black">
        Scheduled for {phase}
      </span>
      <h1 className="text-xl font-bold text-slate-900 mt-3">{title}</h1>
      <p className="text-sm text-slate-600 mt-1.5">{description}</p>
    </section>
  );
}
