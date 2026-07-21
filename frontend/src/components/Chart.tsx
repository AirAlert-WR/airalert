import { createMemo, For, Show } from "solid-js";
import type { DataAirQualityForTime } from "@airalert/shared";
import { CONTROLLER_COLORS, type MetricKey } from "../metrics.ts";

/**
 * Lightweight dependency-free SVG line chart: one line per controller for the
 * selected metric across the time segments.
 */
export default function Chart(props: { data: DataAirQualityForTime[]; metric: MetricKey }) {
    const W = 720;
    const H = 320;
    const P = { l: 48, r: 16, t: 16, b: 36 };

    const model = createMemo(() => {
        const { data, metric } = props;
        const ids = Array.from(
            new Set(data.flatMap((d) => d.entries.map((e) => e.controllerID))),
        ).sort();
        const series = ids.map((id) => ({
            id,
            points: data.map((seg, i) => {
                const entry = seg.entries.find((e) => e.controllerID === id);
                return { i, t: seg.timeStampISO, v: entry ? Number(entry.data[metric]) : null };
            }),
        }));
        const values = series
            .flatMap((s) => s.points.map((p) => p.v))
            .filter((v): v is number => v != null && !Number.isNaN(v));
        const min = values.length ? Math.min(...values) : 0;
        const max = values.length ? Math.max(...values) : 1;
        const pad = (max - min) * 0.1 || 1;
        return { ids, series, min: min - pad, max: max + pad, n: data.length };
    });

    const x = (i: number) => {
        const n = model().n;
        const span = W - P.l - P.r;
        return P.l + (n <= 1 ? span / 2 : (i / (n - 1)) * span);
    };
    const y = (v: number) => {
        const { min, max } = model();
        const span = H - P.t - P.b;
        return P.t + span - ((v - min) / (max - min || 1)) * span;
    };
    const line = (pts: { i: number; v: number | null }[]) =>
        pts.filter((p) => p.v != null)
            .map((p, k) => `${k === 0 ? "M" : "L"}${x(p.i).toFixed(1)},${y(p.v!).toFixed(1)}`)
            .join(" ");

    const ticks = () => {
        const { min, max } = model();
        return [0, 0.25, 0.5, 0.75, 1].map((f) => min + (max - min) * f);
    };
    const color = (idx: number) => CONTROLLER_COLORS[idx % CONTROLLER_COLORS.length];
    const fmtTime = (iso: string) =>
        new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

    return (
        <div class="chart">
            <Show when={model().n > 0} fallback={<p class="muted">No data for this range.</p>}>
                <svg viewBox={`0 0 ${W} ${H}`} class="chart-svg" role="img" aria-label="Air quality over time">
                    <For each={ticks()}>
                        {(t) => (
                            <>
                                <line x1={P.l} x2={W - P.r} y1={y(t)} y2={y(t)} class="grid" />
                                <text x={P.l - 8} y={y(t) + 4} class="axis" text-anchor="end">
                                    {t.toFixed(0)}
                                </text>
                            </>
                        )}
                    </For>
                    <For each={model().series[0]?.points ?? []}>
                        {(p) => (
                            <Show when={p.i % (Math.ceil(model().n / 6) || 1) === 0}>
                                <text x={x(p.i)} y={H - P.b + 20} class="axis" text-anchor="middle">
                                    {fmtTime(p.t)}
                                </text>
                            </Show>
                        )}
                    </For>
                    <For each={model().series}>
                        {(s, idx) => (
                            <>
                                <path d={line(s.points)} fill="none" stroke={color(idx())} stroke-width="2" />
                                <For each={s.points}>
                                    {(p) => (
                                        <Show when={p.v != null}>
                                            <circle cx={x(p.i)} cy={y(p.v!)} r="2.5" fill={color(idx())} />
                                        </Show>
                                    )}
                                </For>
                            </>
                        )}
                    </For>
                </svg>
                <div class="legend">
                    <For each={model().ids}>
                        {(id, idx) => (
                            <span class="legend-item">
                                <span class="swatch" style={{ background: color(idx()) }} />
                                {id}
                            </span>
                        )}
                    </For>
                </div>
            </Show>
        </div>
    );
}
