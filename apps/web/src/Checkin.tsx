import React, { useEffect, useState } from 'react';
import { api, Checkin, todayISO, Unit } from '@lifeos/shared';

type Field = { metric: string; label: string; unit: Unit; kind: 'scale' | 'bool' | 'number' | 'time' | 'text' };
type Section = { title: string; category: string; fields: Field[] };

const SECTIONS: Section[] = [
  {
    title: 'Schlaf', category: 'sleep',
    fields: [
      { metric: 'bedtime', label: 'Schlafenszeit', unit: 'time', kind: 'time' },
      { metric: 'wake_time', label: 'Aufstehzeit', unit: 'time', kind: 'time' },
      { metric: 'at_home', label: 'Zu Hause geschlafen?', unit: 'bool', kind: 'bool' },
      { metric: 'own_bed', label: 'Im eigenen Bett?', unit: 'bool', kind: 'bool' },
      { metric: 'sleep_quality_subj', label: 'Schlafqualität (subjektiv)', unit: 'scale_1_5', kind: 'scale' },
      { metric: 'morning_recovery', label: 'Morgendliche Erholung', unit: 'scale_1_5', kind: 'scale' },
    ],
  },
  {
    title: 'Alltag', category: 'school',
    fields: [
      { metric: 'school_attended', label: 'Schule besucht?', unit: 'bool', kind: 'bool' },
      { metric: 'school_minutes', label: 'Schulzeit (Minuten)', unit: 'min', kind: 'number' },
      { metric: 'homework_done', label: 'Hausaufgaben erledigt?', unit: 'bool', kind: 'bool' },
      { metric: 'study_minutes', label: 'Lernzeit (Minuten)', unit: 'min', kind: 'number' },
      { metric: 'programming_minutes', label: 'Programmierzeit (Minuten)', unit: 'min', kind: 'number' },
    ],
  },
  {
    title: 'Sport & Finanzen', category: 'fitness',
    fields: [
      { metric: 'workout_done', label: 'Training absolviert?', unit: 'bool', kind: 'bool' },
      { metric: 'workout_type', label: 'Trainingsart', unit: 'text', kind: 'text' },
      { metric: 'workout_minutes', label: 'Dauer (Minuten)', unit: 'min', kind: 'number' },
      { metric: 'expense', label: 'Ausgaben (EUR)', unit: 'eur', kind: 'number' },
      { metric: 'expense_category', label: 'Ausgaben-Kategorie', unit: 'text', kind: 'text' },
    ],
  },
  {
    title: 'Wohlbefinden', category: 'mood',
    fields: [
      { metric: 'mood', label: 'Stimmung', unit: 'scale_1_5', kind: 'scale' },
      { metric: 'energy', label: 'Energie', unit: 'scale_1_5', kind: 'scale' },
      { metric: 'stress', label: 'Stress', unit: 'scale_1_5', kind: 'scale' },
    ],
  },
  {
    title: 'Ernährung & Freizeit', category: 'nutrition',
    fields: [
      { metric: 'water_ml', label: 'Wasser (ml)', unit: 'ml', kind: 'number' },
      { metric: 'gaming_minutes', label: 'Gaming (Minuten)', unit: 'min', kind: 'number' },
      { metric: 'friends_minutes', label: 'Zeit mit Freunden (Minuten)', unit: 'min', kind: 'number' },
    ],
  },
];

const emptyValues = (): Record<string, string> => {
  const v: Record<string, string> = {};
  SECTIONS.forEach(s => s.fields.forEach(f => (v[`${s.category}.${f.metric}`] = '')));
  return v;
};

function Scale({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <div className="scale">
      {[1, 2, 3, 4, 5].map(n => (
        <button key={n} type="button" className={String(n) === value ? 'on' : 'sec'}
          onClick={() => onChange(String(n))}>{n}</button>
      ))}
    </div>
  );
}

export default function Checkin() {
  const [d, setD] = useState(todayISO());
  const [values, setValues] = useState<Record<string, string>>(emptyValues);
  const [refl, setRefl] = useState({ good: '', better: '', learned: '', tomorrow: '' });
  const [saved, setSaved] = useState('');

  useEffect(() => {
    api.getCheckin(d).then(c => {
      if (!c) { setValues(emptyValues()); return; }
      const v: Record<string, string> = { ...emptyValues() };
      Object.entries(c.payload).forEach(([cat, entries]) => {
        entries.forEach((e: any) => { v[`${cat}.${e.metric}`] = String(e.value ?? ''); });
      });
      setValues(v);
      setRefl({
        good: c.reflection_good ?? '', better: c.reflection_better ?? '',
        learned: c.reflection_learned ?? '', tomorrow: c.reflection_tomorrow ?? '',
      });
    });
  }, [d]);

  const save = async () => {
    const payload: Record<string, any[]> = {};
    SECTIONS.forEach(s => {
      const entries = s.fields
        .map(f => ({ category: s.category, metric: f.metric, value: values[`${s.category}.${f.metric}`] || null, unit: f.unit }))
        .filter(e => e.value !== null);
      if (entries.length) payload[s.category] = entries;
    });
    await api.saveCheckin({
      date: d, payload,
      reflection_good: refl.good || null, reflection_better: refl.better || null,
      reflection_learned: refl.learned || null, reflection_tomorrow: refl.tomorrow || null,
    } as Checkin);
    setSaved('Gespeichert ✓');
    setTimeout(() => setSaved(''), 2500);
  };

  return (
    <div>
      <div className="card">
        <label>Datum</label>
        <input type="date" value={d} onChange={e => setD(e.target.value)} />
        <div className="dim">Ziel: 2–5 Minuten. Automatisch importierte Werte müssen hier nicht erneut eingegeben werden.</div>
      </div>
      {SECTIONS.map(s => (
        <div className="card" key={s.title}>
          <h2>{s.title}</h2>
          <div className="row">
            {s.fields.map(f => {
              const key = `${s.category}.${f.metric}`;
              const val = values[key];
              const set = (v: string) => setValues(p => ({ ...p, [key]: v }));
              return (
                <div key={key}>
                  <label>{f.label}</label>
                  {f.kind === 'scale' && <Scale value={val} onChange={set} />}
                  {f.kind === 'bool' && (
                    <div className="scale">
                      <button type="button" className={val === 'true' ? 'on' : 'sec'} onClick={() => set('true')}>Ja</button>
                      <button type="button" className={val === 'false' ? 'on' : 'sec'} onClick={() => set('false')}>Nein</button>
                    </div>
                  )}
                  {f.kind === 'number' && <input type="number" inputMode="decimal" value={val} onChange={e => set(e.target.value)} />}
                  {f.kind === 'time' && <input type="time" value={val} onChange={e => set(e.target.value)} />}
                  {f.kind === 'text' && <input type="text" value={val} onChange={e => set(e.target.value)} />}
                </div>
              );
            })}
          </div>
        </div>
      ))}
      <div className="card">
        <h2>Reflexion</h2>
        <label>Was lief heute gut?</label><textarea rows={2} value={refl.good} onChange={e => setRefl(r => ({ ...r, good: e.target.value }))} />
        <label>Was hätte besser laufen können?</label><textarea rows={2} value={refl.better} onChange={e => setRefl(r => ({ ...r, better: e.target.value }))} />
        <label>Was habe ich heute gelernt?</label><textarea rows={2} value={refl.learned} onChange={e => setRefl(r => ({ ...r, learned: e.target.value }))} />
        <label>Was möchte ich morgen erreichen?</label><textarea rows={2} value={refl.tomorrow} onChange={e => setRefl(r => ({ ...r, tomorrow: e.target.value }))} />
      </div>
      <button onClick={save}>Check-in speichern</button>
      <span style={{ marginLeft: 12 }} className="dim">{saved}</span>
    </div>
  );
}
