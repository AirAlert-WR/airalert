import { createResource, createSignal, For, Show } from "solid-js";
import type { Device, MutableSlotSettings, Slot } from "@airalert/shared";
import { api } from "../api.ts";
import SlotDialog from "../components/SlotDialog.tsx";

/**
 * Registration-model management view.
 *
 * Physical **devices** self-register over MQTT and appear under "Available
 * devices". Logical **slots** hold the settings (name + interval); an operator
 * assigns a device to a slot to put it into service.
 */
export default function Devices() {
    const [data, { refetch }] = createResource(async () => {
        const [devices, slots] = await Promise.all([api.listDevices(), api.listSlots()]);
        return { devices, slots };
    });

    const [dialogOpen, setDialogOpen] = createSignal(false);
    const [editing, setEditing] = createSignal<Slot | null>(null);

    const openAdd = () => {
        setEditing(null);
        setDialogOpen(true);
    };
    const openEdit = (s: Slot) => {
        setEditing(s);
        setDialogOpen(true);
    };

    const save = async (settings: MutableSlotSettings) => {
        const current = editing();
        if (current) await api.updateSlot(current.id, settings);
        else await api.createSlot(settings);
        await refetch();
    };

    const removeSlot = async (id: string) => {
        if (!confirm(`Delete slot ${id}?`)) return;
        await api.deleteSlot(id);
        await refetch();
    };

    const assign = async (slotId: string, deviceId: string | null) => {
        await api.assignDevice(slotId, deviceId);
        await refetch();
    };

    const downloadConfig = async () => {
        try {
            await api.downloadBootstrapConfig();
        } catch (err) {
            alert(err instanceof Error ? err.message : "Download failed");
        }
    };

    /** The slot a device is assigned to (undefined if unassigned). */
    const slotForDevice = (deviceId: string): Slot | undefined =>
        data()?.slots.find((s) => s.deviceId === deviceId);

    /** Devices selectable for a slot: unassigned ones plus the slot's current device. */
    const optionsFor = (slot: Slot): Device[] =>
        (data()?.devices ?? []).filter((d) => {
            const assigned = slotForDevice(d.id);
            return !assigned || assigned.id === slot.id;
        });

    return (
        <section>
            <header class="page-head">
                <h1>Devices &amp; Slots</h1>
                <div class="head-actions">
                    <button class="btn ghost" onClick={downloadConfig}>Download config</button>
                    <button class="btn primary" onClick={openAdd}>+ Add slot</button>
                </div>
            </header>

            <Show when={data.error}>
                <p class="error">Failed to load: {String(data.error)}</p>
            </Show>

            <Show when={!data.loading} fallback={<p class="muted">Loading…</p>}>
                {/* ---- Available devices ---- */}
                <h2 class="section-title">Available devices</h2>
                <Show
                    when={(data()?.devices.length ?? 0) > 0}
                    fallback={
                        <p class="muted">
                            No devices yet. Flash the config onto a controller — it will register
                            itself here on first connect.
                        </p>
                    }
                >
                    <div class="grid">
                        <For each={data()?.devices}>
                            {(d) => {
                                const slot = () => slotForDevice(d.id);
                                return (
                                    <article class="card">
                                        <div class="card-top">
                                            <h3 class="mono">{d.id}</h3>
                                            <span class={`badge ${d.online ? "ok" : "off"}`}>
                                                {d.online ? "online" : "offline"}
                                            </span>
                                        </div>
                                        <p class="muted small">
                                            {d.target ?? "unknown target"} · last seen{" "}
                                            {new Date(d.lastSeenISO).toLocaleString()}
                                        </p>
                                        <p class="small">
                                            <Show
                                                when={slot()}
                                                fallback={<span class="muted">unassigned</span>}
                                            >
                                                assigned to <strong>{slot()!.name}</strong>
                                            </Show>
                                        </p>
                                    </article>
                                );
                            }}
                        </For>
                    </div>
                </Show>

                {/* ---- Slots ---- */}
                <h2 class="section-title">Slots</h2>
                <Show
                    when={(data()?.slots.length ?? 0) > 0}
                    fallback={<p class="muted">No slots yet. Add one, then assign a device to it.</p>}
                >
                    <div class="grid">
                        <For each={data()?.slots}>
                            {(s) => (
                                <article class="card">
                                    <div class="card-top">
                                        <h3>{s.name}</h3>
                                        <span class="badge">{s.interval}s</span>
                                    </div>
                                    <p class="mono muted small">{s.id}</p>
                                    <label class="field">
                                        <span>Device</span>
                                        <select
                                            value={s.deviceId ?? ""}
                                            onChange={(e) =>
                                                assign(s.id, e.currentTarget.value || null)}
                                        >
                                            <option value="">— unassigned —</option>
                                            <For each={optionsFor(s)}>
                                                {(d) => (
                                                    <option value={d.id}>
                                                        {d.id}{d.online ? "" : " (offline)"}
                                                    </option>
                                                )}
                                            </For>
                                        </select>
                                    </label>
                                    <div class="card-actions">
                                        <button class="btn ghost sm" onClick={() => openEdit(s)}>Edit</button>
                                        <button class="btn danger sm" onClick={() => removeSlot(s.id)}>Delete</button>
                                    </div>
                                </article>
                            )}
                        </For>
                    </div>
                </Show>
            </Show>

            <SlotDialog
                open={dialogOpen()}
                onOpenChange={setDialogOpen}
                title={editing() ? "Edit slot" : "Add slot"}
                initial={editing() ?? undefined}
                onSave={save}
            />
        </section>
    );
}
