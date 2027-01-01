import { useState } from 'react';
import { ProgressFill } from './motion/motion';
import { supabase } from './supabase';

/** Shown when the bank check is delayed: the customer sends the bank receipt for the admin to check. */
export function ReceiptFallback({ amount, orderId, paymentId, send }: { amount: string; orderId?: string; paymentId?: string; send: (path: string, body: unknown) => Promise<any> }) {
  const [state, setState] = useState<'idle' | 'busy' | 'sent'>('idle'), [error, setError] = useState('');
  async function upload(file?: File) {
    if (!file) return;
    if (!file.type.startsWith('image/') || file.size > 8e6) { setError('Choose an image under 8 MB.'); return; }
    setState('busy'); setError('');
    try {
      const id = (await supabase.auth.getUser()).data.user?.id; if (!id) throw new Error('Please sign in again.');
      const path = `${id}/khqr-${paymentId ? paymentId + '-' : ''}${Date.now()}.${file.name.split('.').pop()?.toLowerCase() || 'jpg'}`;
      const r = await supabase.storage.from('deposit-receipts').upload(path, file, { contentType: file.type }); if (r.error) throw r.error;
      await send('/api/receipt', { path, amount, order_id: orderId || null });
      setState('sent');
    } catch (e: any) { setError(e?.message || 'Upload failed. Try again.'); setState('idle'); }
  }
  if (state === 'sent') return <p className="notice">Receipt sent. We will check it and confirm your payment. Please don’t pay again.</p>;
  return <label className="secondary wide" style={{ display: 'block', textAlign: 'center', cursor: 'pointer' }}>
    <ProgressFill>{state === 'busy' ? 'Sending…' : 'Already paid? Upload receipt'}</ProgressFill>
    <input type="file" accept="image/*" hidden disabled={state === 'busy'} onChange={e => upload(e.target.files?.[0])} />
    {error && <small style={{ display: 'block' }}>{error}</small>}
  </label>;
}
