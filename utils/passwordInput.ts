/**
 * Passwords are Latin only: printable ASCII (letters, digits, symbols, space).
 * Hebrew / Arabic letters typed by mistake are dropped as you type — a password typed on the wrong
 * keyboard layout is a lockout waiting to happen (it fails on the next login from a Latin keyboard).
 */
export function sanitizePassword(text: string): string {
  return text.replace(/[^\x20-\x7E]/g, '');
}

/** iOS opens the Latin keyboard for these fields */
export const PASSWORD_KEYBOARD = 'ascii-capable' as const;
