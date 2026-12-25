/** Whether `tag` is a well-formed BCP 47 language tag, such as `en` or `en-IE`. */
export function isLanguageTag(tag: string): boolean {
  try {
    new Intl.Locale(tag);
    return true;
  } catch {
    return false;
  }
}
