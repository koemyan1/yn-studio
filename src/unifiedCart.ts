import { supabase } from './supabase';
import { flyToCart } from './delight';

export type UnifiedCatalogKind = 'manga' | 'cd';

/** Adds a non-marketplace catalogue item to the customer's existing carts/cart_items cart.
 *  The database migration validates the live catalogue price again at checkout; `price` is
 *  only the display snapshot used by the cart until then. */
export async function addUnifiedCatalogItem(input: {
  kind: UnifiedCatalogKind;
  refId: string;
  price: number;
  snapshot: Record<string, any>;
  source?: HTMLElement | null;
  quantity?: number;
}): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error('Please sign in first.');
  if (!input.refId) throw new Error('This item is not available. Please refresh and try again.');

  const flyPhoto = input.source?.querySelector('.cdSleeve img, .mgCover, img') as HTMLImageElement | null;
  const fly = flyToCart(flyPhoto, input.source);
  try {
    const { data: carts, error: cartError } = await supabase
      .from('carts').select('id,created_at').eq('user_id', userId)
      .order('created_at', { ascending: true }).limit(1);
    if (cartError) throw cartError;
    let cart = carts?.[0];
    if (!cart) {
      const created = await supabase.from('carts').insert({ user_id: userId }).select('id,created_at').single();
      if (created.error) throw created.error;
      cart = created.data;
    }

    let findQuery = supabase.from('cart_items')
      .select('id,quantity').eq('cart_id', cart.id).eq('item_type', input.kind)
      .eq('item_ref', input.refId);
    // The same ready-made CD can be purchased as case-only, disc-only, and both.
    // Keep those choices as separate cart lines instead of merging unlike items.
    if (input.kind === 'cd') findQuery = findQuery.eq('item_snapshot->>cd_option', String(input.snapshot.cd_option || 'both'));
    const { data: existing, error: findError } = await findQuery.limit(1).maybeSingle();
    if (findError) throw findError;
    if (existing) {
      const updated = await supabase.from('cart_items').update({
        quantity: Math.min(999, Number(existing.quantity || 0) + Math.max(1, Math.floor(Number(input.quantity || 1)))),
        price: input.price,
        item_snapshot: input.snapshot,
      }).eq('id', existing.id);
      if (updated.error) throw updated.error;
    } else {
      const inserted = await supabase.from('cart_items').insert({
        cart_id: cart.id,
        product_id: null,
        item_type: input.kind,
        item_ref: input.refId,
        item_snapshot: input.snapshot,
        quantity: Math.min(999, Math.max(1, Math.floor(Number(input.quantity || 1)))),
        selected_options: {},
        price: input.price,
      });
      if (inserted.error) throw inserted.error;
    }
    await fly.landed;
    window.dispatchEvent(new Event('yn-cart-updated'));
    window.dispatchEvent(new Event('yn-cart-badge'));
    window.dispatchEvent(new Event('yn-cart-bump'));
  } catch (error) {
    fly.cancel();
    throw error;
  }
}
