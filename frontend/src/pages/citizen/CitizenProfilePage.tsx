/** The citizen's details, their language, and every update on their reports. */
import { motion } from "framer-motion";
import { Check, LogOut } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { CitizenPortalShell, useMyReports } from "../../components/citizen/CitizenPortalShell";
import { useAuthStore } from "../../lib/authStore";
import { agoL, LANGS, trUpdate, useLang, useT } from "../../lib/i18n";

export function CitizenProfilePage() {
  const t = useT();
  const nav = useNavigate();
  const { lang, setLang } = useLang();
  const { user, logout } = useAuthStore();
  const q = useMyReports();
  if (!user) return null;
  return (
    <CitizenPortalShell>
      <div className="max-w-2xl flex flex-col gap-5">
        <h1 className="text-[26px] leading-8 font-bold tracking-[-0.02em]">{t("pf.title")}</h1>
        <section className="border border-rule rounded-lg bg-card p-5 flex items-center gap-4">
          <span aria-hidden className="w-12 h-12 rounded-full bg-accent text-white grid place-items-center font-bold shrink-0">
            {user.name.split(" ").map((w) => w[0]).slice(0, 2).join("")}
          </span>
          <dl className="flex-1 grid grid-cols-1 sm:grid-cols-3 gap-3 text-sm">
            <div><dt className="text-xs text-muted">{t("pf.name")}</dt><dd className="font-medium">{user.name}</dd></div>
            <div><dt className="text-xs text-muted">{t("pf.email")}</dt><dd className="font-medium break-all">{user.email}</dd></div>
            <div><dt className="text-xs text-muted">{t("pf.phone")}</dt><dd className="font-medium">{user.phone || t("pf.notGiven")}</dd></div>
          </dl>
        </section>

        <section className="border border-rule rounded-lg bg-card p-4">
          <h2 id="pf-lang" className="text-[15px] font-semibold">{t("lang.label")}</h2>
          <p className="text-[13px] text-muted mt-0.5">{t("lang.note")}</p>
          <div role="radiogroup" aria-labelledby="pf-lang" className="mt-3 grid grid-cols-3 gap-2">
            {LANGS.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={lang === l.id} lang={l.id} onClick={() => setLang(l.id)}
                className={`relative rounded-md border px-3 py-2.5 text-left transition-colors ${lang === l.id ? "border-accent" : "border-rule-2 hover:bg-paper"}`}>
                {lang === l.id && <motion.span layoutId="pf-lang-plate" className="absolute inset-0 rounded-md bg-accent-soft" transition={{ duration: 0.2 }} />}
                <span className="relative block text-sm font-semibold">{l.native}</span>
                <span className="relative block text-xs text-muted">{l.english}</span>
                {lang === l.id && <Check size={14} aria-hidden className="absolute top-2 right-2 text-accent" />}
              </button>
            ))}
          </div>
        </section>

        <section className="border border-rule rounded-lg bg-card">
          <h2 className="px-4 py-3 border-b border-rule text-[15px] font-semibold">{t("pf.updates")}</h2>
          {!q.data?.notifications.length ? <p className="p-4 text-sm text-muted">{t("pf.none")}</p> : (
            <ul className="divide-y divide-rule">
              {q.data.notifications.map((n, i) => (
                <li key={i}><Link to={`/citizen/reports/${n.case_id}`} className="block px-4 py-3 hover:bg-paper transition-colors">
                  <span className="block text-sm">{trUpdate(t, n.text)}</span><span className="block text-xs text-muted">{agoL(t, n.at)}</span>
                </Link></li>
              ))}
            </ul>
          )}
        </section>
        <div>
          <button type="button" onClick={async () => { await logout(); nav("/welcome"); }}
            className="btn h-10 px-4 inline-flex items-center gap-2 rounded-md border border-rule-2 bg-card hover:bg-paper text-sm font-semibold">
            <LogOut size={15} aria-hidden />{t("signOut")}
          </button>
        </div>
      </div>
    </CitizenPortalShell>
  );
}
