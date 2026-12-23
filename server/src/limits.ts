/**
 * Most line items one request may send (purchase order, goods receipt or invoice revision).
 * Without a limit, a huge list of invalid items can use up the server's memory during validation.
 */
export const MAX_LINE_ITEMS = 1000;
export const TOO_MANY_LINE_ITEMS = `No more than ${MAX_LINE_ITEMS} line items are allowed.`;
