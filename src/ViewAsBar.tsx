import { useEffect, useState } from 'react';
import { ArrowLeft, UserRound } from 'lucide-react';
import { tr, useLang } from './lang';
import { useViewAs, leaveViewAs } from './viewAs';
import './viewAs.css';

/* The bar shown across the top of every page while an admin is using a customer's account (see viewAs.ts).
   It is outside the routes on purpose: it appears on every customer page, and "Back to admin" is always one tap away. */
export function ViewAsBar() {
  useLang();
  const s = useViewAs();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const el = document.documentElement;
    el.classList.toggle('yn-viewas', !!s);
    return () => el.classList.remove('yn-viewas');
  }, [s]);

  if (!s) return null;
  const who = s.target.name || s.target.email || tr('this customer', 'អតិថិជននេះ');
  return (
    <div className="viewAsBar" role="status" aria-live="polite">
      <UserRound aria-hidden="true" />
      <span className="viewAsText">
        <span className="viewAsPre">{tr('You are using the account of', 'កំពុងប្រើគណនី')}</span>
        <b>{who}</b>
      </span>
      <button
        type="button"
        className="viewAsBack"
        disabled={busy}
        onClick={async () => { setBusy(true); try { await leaveViewAs(); } finally { setBusy(false); } }}
      >
        <ArrowLeft aria-hidden="true" />
        <span>{busy ? tr('Returning…', 'កំពុងត្រឡប់…') : tr('Back to admin', 'ត្រឡប់')}</span>
      </button>
    </div>
  );
}
