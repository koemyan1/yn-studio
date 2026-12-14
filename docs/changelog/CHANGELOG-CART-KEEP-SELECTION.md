# Cart keeps your selection and does not reload
- Selected items stay selected when you go to another page and come back (kept for the visit; cleared on sign out, and items that were removed or bought drop out automatically).
- Coming back to the cart shows it instantly (no loader); it quietly updates in the background.
- Removing an item or changing a quantity updates the list immediately - no page reload. If the server refuses the change, the cart reloads to show the true state.
Edited: src/main.tsx (Cart).
