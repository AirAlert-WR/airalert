import { createResource, createSignal, For, Show } from "solid-js";
import type { ControllerCloudSettings, MutableControllerCloudSettings } from "@airalert/shared";
import { api } from "../api.ts";
import ControllerDialog from "../components/ControllerDialog.tsx";

export default function Controllers() {
    const [items, { refetch }] = createResource(async () => {
        const ids = await api.listControllers();
        return await Promise.all(ids.map((id) => api.getController(id)));
    });

    const [dialogOpen, setDialogOpen] = createSignal(false);
    const [editing, setEditing] = createSignal<ControllerCloudSettings | null>(null);

    const openAdd = () => {
        setEditing(null);
        setDialogOpen(true);
    };
    const openEdit = (c: ControllerCloudSettings) => {
        setEditing(c);
        setDialogOpen(true);
    };

    const save = async (settings: MutableControllerCloudSettings) => {
        const current = editing();
        if (current) await api.updateController(current.id, settings);
        else await api.addController(settings);
        await refetch();
    };

    const remove = async (id: string) => {
        if (!confirm(`Delete controller ${id}?`)) return;
        await api.deleteController(id);
        await refetch();
    };

    return (
        <section>
            <header class="page-head">
                <h1>Controllers</h1>
                <button class="btn primary" onClick={openAdd}>+ Add controller</button>
            </header>

            <Show when={items.error}>
                <p class="error">Failed to load: {String(items.error)}</p>
            </Show>
            <Show when={!items.loading} fallback={<p class="muted">Loading…</p>}>
                <Show
                    when={(items()?.length ?? 0) > 0}
                    fallback={<p class="muted">No controllers yet. Add one to get started.</p>}
                >
                    <div class="grid">
                        <For each={items()}>
                            {(c) => (
                                <article class="card">
                                    <div class="card-top">
                                        <h3>{c.settings.name}</h3>
                                        <span class="badge">{c.settings.interval}s</span>
                                    </div>
                                    <p class="mono muted small">{c.id}</p>
                                    <div class="card-actions">
                                        <Show when={c.configURL}>
                                            <a class="btn ghost sm" href={c.configURL} download={`${c.id}.zip`}>Config</a>
                                        </Show>
                                        <button class="btn ghost sm" onClick={() => openEdit(c)}>Edit</button>
                                        <button class="btn danger sm" onClick={() => remove(c.id)}>Delete</button>
                                    </div>
                                </article>
                            )}
                        </For>
                    </div>
                </Show>
            </Show>

            <ControllerDialog
                open={dialogOpen()}
                onOpenChange={setDialogOpen}
                title={editing() ? "Edit controller" : "Add controller"}
                initial={editing()?.settings}
                onSave={save}
            />
        </section>
    );
}
