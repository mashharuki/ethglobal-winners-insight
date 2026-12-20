import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { en } from "./en";
import { ja } from "./ja";

export type Language = "ja" | "en";
const key = "ewi.language";
// 保存済みの選択を優先し、未選択なら英語圏のブラウザーでは英語、それ以外では日本語にする。
function initialLanguage(): Language {
  try {
    const saved = localStorage.getItem(key);
    if (saved === "ja" || saved === "en") return saved;
  } catch {
    /* 保存を許可しないブラウザーでも言語を切り替えられるようにする。 */
  }
  return navigator.language.toLowerCase().startsWith("en") ? "en" : "ja";
}

// 初期表示と切り替えの両方で、読み上げ用の言語とタブのタイトルも更新する。
i18n.on("languageChanged", (lng) => {
  document.documentElement.lang = lng;
  document.title = `${i18n.t("title")} | ETHGlobal Winners Insight`;
});
void i18n.use(initReactI18next).init({
  resources: { ja: { translation: ja }, en: { translation: en } },
  lng: initialLanguage(),
  fallbackLng: "ja",
  supportedLngs: ["ja", "en"],
  interpolation: { escapeValue: false },
});

export function selectLanguage(language: Language) {
  void i18n.changeLanguage(language);
  try {
    localStorage.setItem(key, language);
  } catch {
    /* 現在のタブだけに適用する。 */
  }
}
