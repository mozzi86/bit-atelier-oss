// ZahlEingabe — number field that keeps the typed text until the field is left (plan 23.12.2026, part B1): "12,5" and "850.000" can be
// typed, the number is taken over on blur or Enter (zahlLesen()). An unreadable text stays, is marked and reported; the old value stays
// in force, and ungueltigeEingabe() lets the caller refuse to save.
//
// In:  wert (number|null|undefined, or stored text), onCommit(number), onLeer() for an emptied field, min (smallest allowed value), input attributes.
// Out: the field; data-zahl-ungueltig="ja" while the text is no valid number.
import React, { useState } from "react";
import { Input } from "@core/components/ui/input";
import { useI18n } from "@core/lib/i18n";
import { zahlLesen, zahlSchreiben } from "@core/lib/zahlEingabe";

/** @param {{wert: any, onCommit: (n: number) => void, onLeer: () => void, min?: number} & Record<string, any>} props */
export default function ZahlEingabe({ wert, onCommit, onLeer, min = 0, className = "", ...rest }) {
  const { t } = useI18n();
  // text = null: not being edited, the field shows the value
  const [text, setText] = useState(/** @type {string|null} */ (null));
  const n = text === null ? null : zahlLesen(text);
  const ungueltig = n !== null && !(n >= min);
  const uebernehmen = () => {
    if (text === null || ungueltig) return;
    setText(null);
    if (n === null) onLeer();
    else if (zahlSchreiben(wert) !== zahlSchreiben(n)) onCommit(n);
  };
  return (
    <Input {...rest} inputMode="decimal" className={`${className} ${ungueltig ? "border-fehler" : ""}`} value={text ?? zahlSchreiben(wert)}
      aria-invalid={ungueltig || undefined} data-zahl-ungueltig={ungueltig ? "ja" : undefined} title={ungueltig ? t("Keine gültige Zahl") : rest.title}
      onChange={(e) => setText(e.target.value)} onBlur={uebernehmen}
      onKeyDown={(e) => { if (e.key === "Enter") uebernehmen(); if (e.key === "Escape") setText(null); }} />
  );
}
