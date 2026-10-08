/** Focus is in a field that is still taking input (an answered, read-only field isn't). */
export function isEditing(target: HTMLElement | null): boolean {
  const field = target?.closest('input, textarea, select');
  return !!field && !(field instanceof HTMLInputElement && field.readOnly);
}
