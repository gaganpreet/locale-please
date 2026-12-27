// The offer on a page, in the language on offer: its reader may not know English.
import type { Place } from './answers';
import { languageOfVersion, siteName } from './names';

const READ_IN: Record<string, string> = {
  ar: 'اقرأ بالعربية',
  bg: 'Прочетете на български',
  ca: 'Llegeix en català',
  cs: 'Číst česky',
  da: 'Læs på dansk',
  de: 'Auf Deutsch lesen',
  el: 'Διαβάστε στα ελληνικά',
  es: 'Leer en español',
  et: 'Loe eesti keeles',
  fi: 'Lue suomeksi',
  fr: 'Lire en français',
  he: 'קריאה בעברית',
  hi: 'हिन्दी में पढ़ें',
  hr: 'Čitaj na hrvatskom',
  hu: 'Olvasás magyarul',
  id: 'Baca dalam bahasa Indonesia',
  it: 'Leggi in italiano',
  ja: '日本語で読む',
  ko: '한국어로 읽기',
  lt: 'Skaityti lietuviškai',
  lv: 'Lasīt latviski',
  nb: 'Les på norsk',
  nl: 'Lees in het Nederlands',
  no: 'Les på norsk',
  pl: 'Czytaj po polsku',
  pt: 'Ler em português',
  ro: 'Citește în română',
  ru: 'Читать на русском',
  sk: 'Čítať po slovensky',
  sl: 'Beri v slovenščini',
  sv: 'Läs på svenska',
  th: 'อ่านเป็นภาษาไทย',
  tr: 'Türkçe oku',
  uk: 'Читати українською',
  vi: 'Đọc bằng tiếng Việt',
  'zh-Hans': '阅读简体中文',
  'zh-Hant': '閱讀繁體中文',
};

/** The words of the offer, and the language that they are in. */
export function offerText(to: string, place: Place | undefined) {
  const { language, script } = new Intl.Locale(to).maximize();
  const lang = language === 'zh' ? `${language}-${script}` : language;
  const text = READ_IN[lang];
  const { region } = new Intl.Locale(to);
  const country = () =>
    text && region
      ? new Intl.DisplayNames([lang], { type: 'region' }).of(region)
      : siteName(to);
  return {
    text: text ?? `Read in ${languageOfVersion(to)}`,
    lang: text ? lang : 'en',
    site: place === 'country' ? country() : place?.host,
  };
}
