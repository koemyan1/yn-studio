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
  /** e.g. { cd_option: 'case' }: the same item with different options becomes a separate cart line */
  options?: Record<string, any>;
  source?: HTMLElement | null;
}): Promise<void> {
  const { data: auth } = await supabase.auth.getUser();
  const userId = auth.user?.id;
  if (!userId) throw new Error('Please sign in first.');
  if (!input.refId) throw new Error('This item is not available. Please refresh and try again.');

  const flyPhoto = (Array.from(input.source?.querySelectorAll('.cdSleeve img, .cdD2 img, .mgCover, img') || []) as HTMLImageElement[]).find(el => el.getBoundingClientRect().width > 0) || null;
  const fly = flyToCart(flyPhoto, input.source);
  try {
    const { data: carts, error: cartError } = await supabase
      .from('carts').select('id,created_at').eq('user_id', userId)
      .order('created_at', { ascending: true }).limit(1);
    if (cartError) throw cartError;
    let cart: { id: any; created_at?: any } | undefined = carts?.[0];
    if (!cart) {
      const created = await supabase.from('carts').insert({ user_id: userId }).select('id').single();
      if (created.error) throw created.error;
      cart = created.data;
    }

    const opts = input.options || {};
    let findQ = supabase.from('cart_items')
      .select('id,quantity').eq('cart_id', cart.id).eq('item_type', input.kind)
      .eq('item_ref', input.refId);
    if (Object.keys(opts).length) findQ = findQ.contains('selected_options', opts);
    const { data: existing, error: findError } = await findQ.limit(1).maybeSingle();
    if (findError) throw findError;
    if (existing) {
      const updated = await supabase.from('cart_items').update({
        quantity: Math.min(999, Number(existing.quantity || 0) + 1),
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
        quantity: 1,
        selected_options: opts,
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
