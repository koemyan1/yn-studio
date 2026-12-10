import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Wallet, X } from 'lucide-react';
import { supabase } from './supabase';
import { tr, useLang } from './lang';
import PaymentScene from './PaymentScenes';
import type { PayProps } from './ServiceOrder';
import './serviceShop.css';
import './cdPay.css';

/* ---------------------------------------------------------------------------------------------
   CD service: paying with KHQR or with the wallet, and the "payment received" celebration.
   - PayMethodPicker   the two choices (KHQR / Wallet) shown in the order sheet and when paying an unpaid order again.
   - payServiceWithWallet  calls the database function pay_service_order_with_wallet (supabase-service-wallet-payment.sql).
                       The browser never sends an amount: the function takes the total the SERVER froze on the order.
   - CdPaidScreen      the celebration after a WALLET payment. A KHQR payment shows the same scene inside the shared KHQR popup
                       (BakongPayModal in main.tsx, scene "cd"), so both ways end with the same animation.
   - CdPayOrder        "Pay now" on an unpaid CD order: choose the method, then pay.
   --------------------------------------------------------------------------------------------- */

export type PayMethod = 'khqr' | 'wallet';
const money = (n: number) => '$' + Number(n || 0).toFixed(2);
const cents = (n: number) => Math.round(Number(n || 0) * 100);

/** The scene waits this long (ms) before the text under it appears; the popup closes by itself a few seconds after that. */
export const CD_HOLD = 2700;

/** True when the dollar balance covers the total (compared in whole cents, so $4.50 pays $4.50). */
export const walletCovers = (balance: number | null, total: number) => balance !== null && total > 0 && cents(balance) >= cents(total);

/** Which method is really in use, and whether the customer can pay with it right now (KHQR switched off / wallet too low). */
export function resolveMethod(wanted: PayMethod, o: { khqrOff: boolean; walletOk: boolean }): { method: PayMethod; can: boolean } {
  const method: PayMethod = wanted === 'wallet' ? (o.walletOk || o.khqrOff ? 'wallet' : 'khqr') : (o.khqrOff ? 'wallet' : 'khqr');
  return { method, can: method === 'wallet' ? o.walletOk : !o.khqrOff };
}

/** The customer's dollar wallet balance. null = not signed in or not readable. */
export function useWalletUsd() {
  const [bal, setBal] = useState<number | null>(null);
  const refresh = useCallback(async () => {
    try {
      const { data } = await supabase.auth.getUser();
      const u = data.user?.id;
      if (!u) { setBal(null); return; }
      const r = await supabase.from('wallets').select('balance').eq('user_id', u).order('balance', { ascending: false }).limit(1).maybeSingle();
      setBal(r.error ? null : Number((r.data as any)?.balance || 0));
    } catch { setBal(null); }
  }, []);
  useEffect(() => { refresh(); }, [refresh]);
  return [bal, refresh] as const;
}

export type WalletPaid = { balance: number | null; orderNumber: string };

/** Pays an unpaid service order from the dollar wallet. Throws an Error with a message the customer can read. */
export async function payServiceWithWallet(orderId: string): Promise<WalletPaid> {
  const r = await supabase.rpc('pay_service_order_with_wallet', { p_order_id: orderId });
  if (r.error) {
    throw new Error(/pay_service_order_with_wallet|schema cache/i.test(r.error.message)
      ? tr('Wallet payment is not available right now.', 'ការទូទាត់ពីកាបូបមិនទាន់អាចប្រើបានទេ។')
      : r.error.message);
  }
  const d: any = r.data || {};
  return { balance: d.balance != null && Number.isFinite(Number(d.balance)) ? Number(d.balance) : null, orderNumber: String(d.order_number || '') };
}

/* ============================================ the two choices ============================================ */

export function PayMethodPicker({ method, onChange, total, balance, bakongOn }: {
  method: PayMethod; onChange: (m: PayMethod) => void; total: number; balance: number | null; bakongOn: boolean | null | undefined;
}) {
  useLang();
  const nav = useNavigate();
  const khqrOff = bakongOn === false;
  const low = balance !== null && total > 0 && !walletCovers(balance, total);
  return (
    <div className="ssGroup cdPay">
      <span className="ssLabel">{tr('How do you want to pay?', 'តើអ្នកចង់បង់ប្រាក់ដោយរបៀបណា?')}</span>
      <div className="cdPayOpts" role="radiogroup" aria-label={tr('Payment method', 'វិធីទូទាត់')}>
        <button type="button" role="radio" aria-checked={method === 'khqr'} className={'cdPayOpt' + (method === 'khqr' ? ' on' : '')} disabled={khqrOff} onClick={() => onChange('khqr')}>
          <span className="cdPayBadge k" aria-hidden="true">KHQR</span>
          <span className="cdPayText"><b>KHQR</b><small>{khqrOff ? tr('Not available right now', 'មិនទាន់អាចប្រើបានទេ') : tr('Scan with your banking app', 'ស្កេនជាមួយកម្មវិធីធនាគាររបស់អ្នក')}</small></span>
          <i className="cdRadio" aria-hidden="true" />
        </button>
        <button type="button" role="radio" aria-checked={method === 'wallet'} className={'cdPayOpt' + (method === 'wallet' ? ' on' : '')} disabled={balance === null || low} onClick={() => onChange('wallet')}>
          <span className="cdPayBadge w" aria-hidden="true"><Wallet /></span>
          <span className="cdPayText"><b>{tr('Wallet', 'កាបូប')}</b>
            <small>{balance === null ? tr('Balance unavailable', 'មិនអាចមើលសមតុល្យបាន') : low ? `${money(balance)} · ${tr('not enough', 'មិនគ្រប់គ្រាន់')}` : `${tr('Balance', 'សមតុល្យ')} ${money(balance)}`}</small></span>
          <i className="cdRadio" aria-hidden="true" />
        </button>
      </div>
      {khqrOff && <p className="ssHint">{tr('KHQR is not available right now. You can pay from your wallet.', 'KHQR មិនទាន់អាចប្រើបានទេ។ អ្នកអាចបង់ពីកាបូបរបស់អ្នកបាន។')}</p>}
      {low && <button type="button" className="cdTopUp" onClick={() => nav('/wallet')}>{tr('Top up your wallet', 'បញ្ចូលទឹកប្រាក់ក្នុងកាបូប')}</button>}
    </div>
  );
}

/* ============================================ payment received (wallet) ============================================ */

/** The amount counts up from $0.00 once the scene is ready to show it. */
function CountUp({ to, delay }: { to: number; delay: number }) {
  const [v, setV] = useState(0);
  useEffect(() => {
    if (!Number.isFinite(to)) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) { setV(to); return; }
    let raf = 0;
    const t0 = performance.now() + delay;
    const step = (now: number) => {
      const p = Math.min(1, Math.max(0, (now - t0) / 1100));
      setV(to * (1 - Math.pow(1 - p, 3)));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [to, delay]);
  return <>{money(v)}</>;
}

/** Same popup frame and the same "disc + ring + confetti" scene the KHQR popup shows, for a payment made from the wallet. */
export function CdPaidScreen({ total, orderNumber, balance, image, onDone }: {
  total: number; orderNumber: string; balance: number | null; image?: string; onDone: () => void;
}) {
  useLang();
  const paidAt = useMemo(() => new Date(), []);
  const done = useRef(onDone);
  done.current = onDone;
  useEffect(() => {
    try { navigator.vibrate?.([40, 70, 110]); } catch { /* not supported */ }
    const t = window.setTimeout(() => done.current(), CD_HOLD + 5200);
    return () => window.clearTimeout(t);
  }, []);
  return (
    <div className="payModal" onClick={onDone}>
      <div className="payModalCard" onClick={e => e.stopPropagation()}>
        <button type="button" className="icon payClose" onClick={onDone} aria-label={tr('Close', 'បិទ')}><X /></button>
        <div className="payDone k-cd" style={{ ['--tx' as any]: CD_HOLD + 'ms' }} role="status" aria-live="polite">
          <PaymentScene kind="cd" amountText={money(total)} image={image} />
          <h3>{tr('Payment received', 'បានទទួលការទូទាត់')}</h3>
          <p className="payDoneSub">{tr('We are getting your CD ready. You can follow it in "Your CD orders".', 'យើងកំពុងរៀបចំស៊ីឌីរបស់អ្នក។ អ្នកអាចតាមដានវាក្នុង «ការបញ្ជាទិញស៊ីឌីរបស់អ្នក»។')}</p>
          <div className="payDoneAmt"><CountUp to={total} delay={CD_HOLD} /></div>
          <dl className="payDoneRows">
            <div><dt>{tr('Paid with', 'បង់ដោយ')}</dt><dd>{tr('Wallet', 'កាបូប')}</dd></div>
            <div><dt>{tr('For', 'សម្រាប់')}</dt><dd>{orderNumber ? tr('CD order', 'ការបញ្ជាទិញស៊ីឌី') + ' #' + orderNumber : tr('Your CD order', 'ការបញ្ជាទិញស៊ីឌីរបស់អ្នក')}</dd></div>
            {balance !== null && <div><dt>{tr('Wallet balance', 'សមតុល្យកាបូប')}</dt><dd>{money(balance)}</dd></div>}
            <div><dt>{tr('Date', 'កាលបរិច្ឆេទ')}</dt><dd>{paidAt.toLocaleString(undefined, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })}</dd></div>
          </dl>
          <button type="button" className="wide" onClick={onDone}>{tr('Done', 'រួចរាល់')}</button>
          <i className="payDoneBar" aria-hidden="true" />
        </div>
      </div>
    </div>
  );
}

/* ============================================ pay an unpaid CD order ============================================ */

/** "Pay now" on a CD order that is waiting for payment: pick KHQR or wallet, then pay. */
export function CdPayOrder({ orderId, total, PayModal, bakongOn, onClose, onPaid }: {
  orderId: string; total: number; PayModal: React.ComponentType<PayProps>; bakongOn: boolean | null | undefined; onClose: () => void; onPaid: () => void;
}) {
  useLang();
  const [bal, refreshBal] = useWalletUsd();
  const [want, setWant] = useState<PayMethod>('khqr');
  const [stage, setStage] = useState<'choose' | 'khqr' | 'done'>('choose');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [paid, setPaid] = useState<WalletPaid | null>(null);
  const { method, can } = resolveMethod(want, { khqrOff: bakongOn === false, walletOk: walletCovers(bal, total) });

  async function go() {
    if (busy || !can) return;
    setErr('');
    if (method === 'khqr') { setStage('khqr'); return; }
    setBusy(true);
    try {
      const r = await payServiceWithWallet(orderId);
      setPaid(r); setStage('done');
    } catch (e: any) {
      setErr(e?.message || tr('Could not take the payment. Please try again.', 'មិនអាចទូទាត់បានទេ។ សូមព្យាយាមម្ដងទៀត។'));
    } finally { setBusy(false); refreshBal(); }
  }

  if (stage === 'khqr') return <PayModal svc={{ orderId, scene: 'cd' }} onClose={() => setStage('choose')} onPaid={onPaid} />;
  if (stage === 'done' && paid) return <CdPaidScreen total={total} orderNumber={paid.orderNumber} balance={paid.balance} onDone={onPaid} />;
  return (
    <div className="payModal" onClick={onClose}>
      <div className="payModalCard cdPayCard" role="dialog" aria-modal="true" aria-label={tr('Pay for your CD', 'បង់ប្រាក់សម្រាប់ស៊ីឌីរបស់អ្នក')} onClick={e => e.stopPropagation()}>
        <button type="button" className="icon payClose" onClick={onClose} aria-label={tr('Close', 'បិទ')}><X /></button>
        <span className="eyebrow">{tr('CD order', 'ការបញ្ជាទិញស៊ីឌី')}</span>
        <h2>{tr('Pay for your CD', 'បង់ប្រាក់សម្រាប់ស៊ីឌីរបស់អ្នក')}</h2>
        <p className="cdPayTotal">{money(total)}</p>
        <PayMethodPicker method={method} onChange={setWant} total={total} balance={bal} bakongOn={bakongOn} />
        {err && <p className="svcErr" role="alert">{err}</p>}
        <button type="button" className="wide cdPayGo" disabled={busy || !can} onClick={go}>
          {busy ? tr('Please wait…', 'សូមរង់ចាំ…') : `${method === 'wallet' ? tr('Pay with wallet', 'បង់ពីកាបូប') : tr('Pay with KHQR', 'បង់តាម KHQR')} · ${money(total)}`}
        </button>
      </div>
    </div>
  );
}
