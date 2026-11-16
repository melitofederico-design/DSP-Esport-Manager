import { getLang, setLang, type Lang } from "../lib/i18n";
import { supabase } from "../lib/supabase";

// Selettore della lingua (italiano / inglese). Da collegati la scelta resta salvata nel profilo.
export default function LanguagePicker({ saveToProfile }: { saveToProfile?: boolean }) {
  async function change(l: Lang) {
    if (saveToProfile) await supabase.rpc("set_my_language", { p_language: l });
    setLang(l);
  }
  return (
    <label className="lang-pick" translate="no">
      <span aria-hidden>🌐</span>
      <select value={getLang()} onChange={(e) => void change(e.target.value as Lang)} aria-label="Lingua / Language">
        <option value="it">Italiano</option>
        <option value="en">English</option>
      </select>
    </label>
  );
}
