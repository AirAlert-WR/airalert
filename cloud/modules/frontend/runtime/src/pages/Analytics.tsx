import { Tabs } from "@kobalte/core/tabs";
import { createResource, createSignal, For } from "solid-js";
import { api } from "../api.ts";
import Chart from "../components/Chart.tsx";
import { METRICS, type MetricKey } from "../metrics.ts";

const RANGES = [
    { label: "1h", hours: 1 },
    { label: "6h", hours: 6 },
    { label: "24h", hours: 24 },
];
const SEGMENTS = 12;

export default function Analytics() {
    const [metric, setMetric] = createSignal<MetricKey>("pm2_5");
    const [rangeHours, setRangeHours] = createSignal(6);

    const [data] = createResource(rangeHours, async (hours) => {
        const until = new Date(Date.now() - hours * 3600_000).toISOString();
        return await api.getDataForTime(until, SEGMENTS);
    });

    return (
        <section>
            <header class="page-head">
                <h1>Analytics</h1>
                <div class="range-group">
                    <For each={RANGES}>
                        {(r) => (
                            <button
                                class={`btn sm ${rangeHours() === r.hours ? "primary" : "ghost"}`}
                                onClick={() => setRangeHours(r.hours)}
                            >
                                {r.label}
                            </button>
                        )}
                    </For>
                </div>
            </header>

            <Tabs value={metric()} onChange={(v) => setMetric(v as MetricKey)}>
                <Tabs.List class="tabs">
                    <For each={METRICS}>
                        {(m) => <Tabs.Trigger value={m.key} class="tab">{m.label}</Tabs.Trigger>}
                    </For>
                    <Tabs.Indicator class="tab-indicator" />
                </Tabs.List>
            </Tabs>

            <div class="panel">
                {data.loading
                    ? <p class="muted">Loading…</p>
                    : data.error
                    ? <p class="error">Failed to load: {String(data.error)}</p>
                    : <Chart data={data() ?? []} metric={metric()} />}
            </div>
        </section>
    );
}
