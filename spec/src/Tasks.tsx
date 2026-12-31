import tasks from "./tasks.json";

type Task = { id: string; title: string; state: string; after: string[] };

const groups = [
  ["check", "Gebaut, wartet auf deinen Blick"],
  ["blocked", "Hängt fest, wartet auf dich"],
  ["running", "In Arbeit"],
  ["ready", "Freigegeben, kommt als Nächstes"],
  ["planned", "Geplant"],
  ["done", "Fertig"],
] as const;

/** The board as it was when the page was built. The workflow writes tasks.json; in the repo it is empty. */
export function Tasks() {
  const all = tasks as Task[];
  if (!all.length) return null;
  const open = new Set(all.filter(({ state }) => state !== "done" && state !== "check").map(({ id }) => id));
  return (
    <section className="yolk" id="aufgaben">
      <div className="wrap">
        <h2>Aufgaben</h2>
        <p className="lead">{open.size} offen, {all.length - open.size} gebaut.</p>
        <div className="board">
          {groups.map(([state, name]) => {
            const list = all.filter((task) => task.state === state);
            return list.length > 0 && (
              <div key={state} className={state}>
                <h3>{name} <span>{list.length}</span></h3>
                <ul>
                  {list.map(({ id, title, after }) => {
                    const waits = after.filter((other) => open.has(other));
                    return <li key={id}><span className="no">{id}</span><b>{title}</b>{waits.length > 0 && <small>nach {waits.join(", ")}</small>}</li>;
                  })}
                </ul>
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
}
