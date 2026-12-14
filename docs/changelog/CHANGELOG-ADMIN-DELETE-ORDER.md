# Admin can completely delete an order

- Admin > Orders: new trash button on every order card (asks for confirmation, warns if the order was already paid).
- New SQL `supabase/sql/supabase-admin-delete-order.sql` -> `admin_delete_order(uuid)` (admin only): returns the coupon use, clears anything still linked to the order, removes its notifications and deletes the order + its items.
- The order disappears from the customer's Orders page within a few seconds (the page already refreshes every 4s); an order screen the customer has open closes by itself.
- Deleting does NOT refund money. Refund first via Customers > Adjust wallet if needed.
