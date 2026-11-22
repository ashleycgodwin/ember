/**
 * Remembers which card was on top, so coming back from a contact's detail page
 * (browser Back) or from adding a card lands you on the same card.
 * Lives in sessionStorage: it resets when the tab closes.
 */
const KEY = "ember_card_focus";

export function getCardFocus(): string | undefined {
  try {
    return window.sessionStorage.getItem(KEY) ?? undefined;
  } catch {
    return undefined;
  }
}

export function setCardFocus(id: string): void {
  try {
    window.sessionStorage.setItem(KEY, id);
  } catch {
    // Not critical: the stack just starts at the first card
  }
}
