import type { ModulationRoute, OscSlot } from "@/objects/synth";
import { formatDepth, routeSourceLabel, routeTargetLabel } from "../functions/describe";

function concerns(route: ModulationRoute, slot: OscSlot) {
  return route.target.endsWith(slot) || route.source === `osc${slot}` || route.target === "cutoff" || route.target === "volume";
}

/** Lists the routes stored in the patch graph. Nothing is shown that the patch does not contain. */
export function ModulationList({ routes, slot }: { routes: readonly ModulationRoute[]; slot: OscSlot }) {
  return (
    <section aria-labelledby="modulation-heading" className="mt-9">
      <h2 id="modulation-heading" className="text-[1.3rem] font-semibold tracking-[-0.01em]">Modulation</h2>
      {routes.length === 0 ? (
        <p className="mt-3 border-b border-ink/20 pb-4 text-[0.95rem] text-ink/70">
          No modulation routes in this patch. The WT position stays where you set it.
        </p>
      ) : (
        <>
          <ul className="mt-3 border-t border-ink/20">
            {routes.map(route => (
              <li
                key={`${route.source}->${route.target}`}
                className={`flex items-baseline justify-between gap-4 border-b border-ink/20 py-3.5 text-[1.1rem] ${concerns(route, slot) ? "" : "text-ink/55"}`}
              >
                <span>
                  {routeSourceLabel(route.source)}
                  <span aria-hidden="true" className="mx-3">→</span>
                  <span className="sr-only"> to </span>
                  {routeTargetLabel(route.target)}
                </span>
                <span className="tabular-nums">{formatDepth(route.depth)}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3 text-xs text-ink/65">
            Audition plays these routes from the compiled patch. The graph shows the base wavetable position.
          </p>
        </>
      )}
    </section>
  );
}
