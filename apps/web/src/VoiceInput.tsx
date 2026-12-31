import React, { useState } from "react";
import { api, Entry } from "@lifeos/shared";

/** Spracheingabe: Web Speech API (Browser-Diktat) + regelbasiertes Parsing.
 *  Erkannte Werte werden NUR nach Bestätigung gespeichert. */
export default function VoiceInput() {
  const [listening, setListening] = useState(false);
  const [text, setText] = useState("");
  const [parsed, setParsed] = useState<(Partial<Entry> & { metric: string })[]>(
    [],
  );
  const [checked, setChecked] = useState<Record<string, boolean>>({});
  const [saved, setSaved] = useState("");

  const start = () => {
    const SR =
      (window as any).SpeechRecognition ??
      (window as any).webkitSpeechRecognition;
    if (!SR) {
      alert(
        "Dein Browser unterstützt keine Spracherkennung. Bitte Text eintippen.",
      );
      return;
    }
    const rec = new SR();
    rec.lang = "de-DE";
    rec.interimResults = false;
    rec.onresult = (e: any) => {
      setText((t) =>
        (t + " " + e.results[e.results.length - 1][0].transcript).trim(),
      );
    };
    rec.onend = () => setListening(false);
    setListening(true);
    rec.start();
  };

  const analyze = async () => {
    const p = await api.parseVoice(text);
    setParsed(p);
    setChecked(Object.fromEntries(p.map((_, i) => [String(i), true])));
    setSaved("");
  };

  const confirm = async () => {
    const chosen = parsed.filter((_, i) => checked[String(i)]);
    if (chosen.length)
      await api.bulkEntries(
        chosen.map((e) => ({ ...e, confidence: "confirmed" })),
      );
    setSaved(`${chosen.length} Werte gespeichert ✓`);
    setParsed([]);
    setText("");
  };

  return (
    <div>
      <div className="card">
        <h2>Spracheingabe</h2>
        <p className="dim">
          Erzähl deinen Tag. Das System erfindet keine Werte – alles Unklare
          bleibt unbestätigt und wird erst nach deiner Prüfung gespeichert.
        </p>
        <button onClick={start} disabled={listening}>
          {listening ? "Höre zu…" : "🎙 Aufnahme starten"}
        </button>
        <label>Oder Text eingeben</label>
        <textarea
          rows={4}
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Heute bin ich um halb sieben aufgestanden, war 6 Stunden in der Schule…"
        />
        <button onClick={analyze} disabled={!text.trim()} className="sec">
          Analysieren
        </button>
      </div>
      {parsed.length > 0 && (
        <div className="card">
          <h2>Erkannte Werte – bitte bestätigen</h2>
          {parsed.map((p, i) => (
            <label key={i} className="chk">
              <input
                type="checkbox"
                checked={checked[String(i)] !== false}
                onChange={(e) =>
                  setChecked((c) => ({ ...c, [String(i)]: e.target.checked }))
                }
              />
              <b>
                {p.category} / {p.metric}
              </b>
              : {String(p.value)} ({p.unit})
            </label>
          ))}
          <button onClick={confirm}>Bestätigte Werte speichern</button>
          <span style={{ marginLeft: 12 }} className="dim">
            {saved}
          </span>
        </div>
      )}
    </div>
  );
}
