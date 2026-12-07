import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = f => fs.readFileSync(path.join(root, f), 'utf8');

test('delivery coupons: SQL adds the types and works the discount out from the frozen delivery fee', () => {
  const sql = read('supabase/sql/supabase-coupon-delivery.sql');
  assert.match(sql, /check \(type in \('percent', 'fixed', 'delivery_percent', 'delivery_fixed'\)\)/);
  assert.match(sql, /delivery_percent' then d = p_fee \* c\.value \/ 100/);
  assert.match(sql, /least\(d, p_fee\)/, 'never more than the delivery fee');
  assert.match(sql, /yn_coupon_discount\(c\.id, o\.subtotal, coalesce\(o\.fees, 0\)\)/, 'apply uses the order fee the server froze');
  assert.match(sql, /total = greatest\(0, subtotal \+ coalesce\(fees, 0\) - d\)/);
  assert.match(sql, /drop function if exists public\.validate_coupon\(text, numeric\);/);
  for (const fn of ['yn_coupon_discount(uuid, numeric, numeric)', 'validate_coupon(text, numeric, numeric)', 'apply_coupon_to_order(uuid, text)']) {
    assert.ok(sql.includes(`revoke all on function public.${fn} from public, anon;`), fn);
    assert.ok(sql.includes(`grant execute on function public.${fn} to authenticated;`), fn);
  }
  assert.match(read('supabase/sql/RUN-ORDER.md'), /`supabase-coupon-delivery\.sql`/);
});

test('delivery coupons: admin can create them and the checkout takes them off the delivery fee only', () => {
  const m = read('src/main.tsx');
  assert.match(m, /value="free_delivery">Free delivery/);
  assert.match(m, /type:isFree\?'delivery_percent':form\.type,value:isFree\?100:/, 'free delivery = 100% off delivery');
  assert.match(m, /p_fee:deliveryFee\.fee/, 'checkout sends the fee for the preview');
  assert.match(m, /total=Math\.max\(0,subtotal\+deliveryFee\.fee-discountShown\)/);
});
