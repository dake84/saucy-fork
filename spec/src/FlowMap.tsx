import { useEffect, useRef } from "react";
import { edges, H, nodes, NH, NW, W, type Path } from "./data";

/** All screens. The chosen path is printed bold and numbered. */
export function FlowMap({ path, step, onStep }: { path: Path; step: number; onStep: (index: number) => void }) {
  const map = useRef<HTMLDivElement>(null);
  const x = nodes.find((node) => node.id === path.steps[step].at)!.x;
  // On a phone only a part of the map fits, so it follows the step.
  useEffect(() => {
    const box = map.current;
    if (!box) return;
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    box.scrollTo({ left: ((x + NW / 2) / W) * box.scrollWidth - box.clientWidth / 2, behavior: calm ? "auto" : "smooth" });
  }, [x, path]);
  const used = new Set(path.steps.slice(1).map((s, i) => `${path.steps[i].at}>${s.at}`));
  const numbers = (id: string) => path.steps.flatMap((s, i) => (s.at === id ? [i] : []));
  const draw = (on: boolean) =>
    Object.entries(edges).filter(([key]) => used.has(key) === on).map(([key, d]) => (
      <path key={key} d={d} className={on ? "edge on" : "edge"} markerEnd={`url(#${on ? "tip-on" : "tip"})`} />
    ));
  return (
    <div ref={map} className="map" tabIndex={0} role="region" aria-label="Karte aller Seiten, seitlich scrollbar">
      <svg viewBox={`0 0 ${W} ${H}`} role="group" aria-label={`Weg: ${path.steps.map((s) => nodes.find((n) => n.id === s.at)!.name).join(", ")}`}>
        <defs>
          <marker id="tip" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto"><path d="M0 0 8 4 0 8z" fill="#e98b86" /></marker>
          <marker id="tip-on" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="3.4" markerHeight="3.4" orient="auto"><path d="M0 0 8 4 0 8z" fill="#ffc629" /></marker>
        </defs>
        {draw(false)}
        {draw(true)}
        {nodes.map((node) => {
          const at = numbers(node.id);
          const on = at.length > 0;
          const now = path.steps[step].at === node.id;
          const next = at.find((index) => index > step) ?? at[0];
          return (
            <g key={node.id} transform={`translate(${node.x} ${node.y})`} className={`node ${on ? "on" : ""} ${now ? "now" : ""}`}
              {...(on && { role: "button", tabIndex: 0, "aria-label": `Schritt ${at.map((i) => i + 1).join(" und ")}: ${node.name}`,
                onClick: () => onStep(next),
                onKeyDown: (event: React.KeyboardEvent) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); onStep(next); } } })}>
              <rect width={NW} height={NH} rx="10" strokeDasharray={node.state === "planned" ? "7 5" : undefined} />
              <text x={NW / 2} y="33" className="name">{node.name}</text>
              <text x={NW / 2} y="54" className="hint">{node.hint}</text>
              {at.map((index, i) => (
                <g key={index} transform={`translate(${4 + i * 30} -2)`}>
                  <circle r="14" className={index === step ? "no now" : "no"} />
                  <text y="5" className={index === step ? "digit now" : "digit"}>{index + 1}</text>
                </g>
              ))}
            </g>
          );
        })}
      </svg>
    </div>
  );
}
