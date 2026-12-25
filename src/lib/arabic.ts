/** Arabic number agreement and the short sentences built on it. */

interface Forms {
  one: string;
  two: string;
  /** After 3 to 10. */
  few: string;
  /** After 11 and up. */
  many: string;
}

export function counted(n: number, forms: Forms): string {
  if (n === 1) return forms.one;
  if (n === 2) return forms.two;
  const tail = n % 100;
  if (n === 0 || (tail >= 3 && tail <= 10)) return `${n} ${forms.few}`;
  return `${n} ${forms.many}`;
}

export const lectureCount = (n: number) =>
  counted(n, { one: 'محاضرة', two: 'محاضرتين', few: 'محاضرات', many: 'محاضرة' });

export const dayCount = (n: number) =>
  counted(n, { one: 'يوم', two: 'يومين', few: 'أيام', many: 'يوم' });

export const marksCount = (n: number) =>
  counted(n, { one: 'درجة واحدة', two: 'درجتين', few: 'درجات', many: 'درجة' });

/** The unit alone, for layouts that print the figure separately. */
export const marksUnit = (n: number) => (n >= 3 && n <= 10 ? 'درجات' : 'درجة');

export function joinArabic(items: string[]): string {
  return items.join(' و');
}
