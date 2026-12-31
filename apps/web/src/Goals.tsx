import React, { useEffect, useState } from "react";
import { api, Goal } from "@lifeos/shared";

export default function Goals() {
  const [goals, setGoals] = useState<Goal[]>([]);
  const [form, setForm] = useState<Partial<Goal>>({
    title: "",
    category: "goals",
    start_date: new Date().toISOString().slice(0, 10),
  });

  const load = () => api.getGoals().then(setGoals);
  useEffect(() => {
    load();
  }, []);

  const add = async () => {
    if (!form.title) return;
    await api.saveGoal(form as Goal);
    setForm({
      title: "",
      category: "goals",
      start_date: new Date().toISOString().slice(0, 10),
    });
    load();
  };

  const setProgress = async (g: Goal, p: number) => {
    await api.saveGoal({
      ...g,
      progress: p,
      status: p >= 100 ? "done" : g.status === "done" ? "active" : g.status,
    });
    load();
  };

  return (
    <div>
      <div className="card">
        <h2>Neues Ziel</h2>
        <div className="row">
          <div>
            <label>Titel</label>
            <input
              value={form.title}
              onChange={(e) =>
                setForm((f) => ({ ...f, title: e.target.value }))
              }
            />
          </div>
          <div>
            <label>Kategorie</label>
            <select
              value={form.category}
              onChange={(e) =>
                setForm((f) => ({ ...f, category: e.target.value as any }))
              }
            >
              {[
                "sleep",
                "health",
                "fitness",
                "school",
                "productivity",
                "finance",
                "growth",
                "goals",
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </div>
          <div>
            <label>Zieldatum</label>
            <input
              type="date"
              value={form.target_date ?? ""}
              onChange={(e) =>
                setForm((f) => ({ ...f, target_date: e.target.value }))
              }
            />
          </div>
          <div>
            <label>Messbares Kriterium</label>
            <input
              value={form.measurable ?? ""}
              onChange={(e) =>
                setForm((f) => ({ ...f, measurable: e.target.value }))
              }
            />
          </div>
        </div>
        <button onClick={add}>Ziel hinzufügen</button>
      </div>
      <div className="card">
        <h2>Ziele</h2>
        {goals.length === 0 && (
          <div className="dim">Noch keine Ziele definiert.</div>
        )}
        {goals.map((g) => (
          <div
            key={g.id}
            style={{ borderBottom: "1px solid #2c3140", padding: "10px 0" }}
          >
            <b>{g.title}</b>{" "}
            <span className="dim">
              [{g.category}] {g.status} · Ziel: {g.target_date ?? "offen"}
            </span>
            <div
              style={{
                display: "flex",
                alignItems: "center",
                gap: 10,
                marginTop: 6,
              }}
            >
              <input
                type="range"
                min={0}
                max={100}
                value={g.progress}
                onChange={(e) =>
                  setGoals((gs) =>
                    gs.map((x) =>
                      x.id === g.id ? { ...x, progress: +e.target.value } : x,
                    ),
                  )
                }
                onMouseUp={() => setProgress(g, g.progress)}
                style={{ flex: 1 }}
              />
              <span>{Math.round(g.progress)}%</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
