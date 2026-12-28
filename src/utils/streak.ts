/** AAAA-MM-DD no fuso do aparelho. */
export function localDay(date = new Date()): string {
  return [date.getFullYear(), String(date.getMonth() + 1).padStart(2, "0"), String(date.getDate()).padStart(2, "0")].join("-");
}

/** Dias seguidos com registro. Um dia que ainda não acabou não quebra a sequência. */
export function streakOf(days: string[], today = new Date()): number {
  const known = new Set(days);
  const cursor = new Date(today.getFullYear(), today.getMonth(), today.getDate(), 12);
  if (!known.has(localDay(cursor))) cursor.setDate(cursor.getDate() - 1);
  let count = 0;
  while (known.has(localDay(cursor))) {
    count++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return count;
}
