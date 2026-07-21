import Dialog from "corvu/dialog";
import { createEffect, createSignal, Show } from "solid-js";
import type { MutableControllerCloudSettings } from "@airalert/shared";

/** Add/edit a controller. Controlled via `open` / `onOpenChange`. */
export default function ControllerDialog(props: {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    title: string;
    initial?: MutableControllerCloudSettings;
    onSave: (settings: MutableControllerCloudSettings) => Promise<void>;
}) {
    const [name, setName] = createSignal("");
    const [intervalSec, setIntervalSec] = createSignal(15);
    const [error, setError] = createSignal<string | null>(null);
    const [busy, setBusy] = createSignal(false);

    createEffect(() => {
        if (props.open) {
            setName(props.initial?.name ?? "");
            setIntervalSec(props.initial?.interval ?? 15);
            setError(null);
        }
    });

    const submit = async (e: Event) => {
        e.preventDefault();
        if (name().trim().length < 1) return setError("Name is required");
        if (intervalSec() < 10) return setError("Interval must be at least 10 seconds");
        setBusy(true);
        setError(null);
        try {
            await props.onSave({ name: name().trim(), interval: intervalSec() });
            props.onOpenChange(false);
        } catch (err) {
            setError(err instanceof Error ? err.message : "Save failed");
        } finally {
            setBusy(false);
        }
    };

    return (
        <Dialog open={props.open} onOpenChange={props.onOpenChange}>
            <Dialog.Portal>
                <Dialog.Overlay class="overlay" />
                <Dialog.Content class="dialog">
                    <Dialog.Label class="dialog-title">{props.title}</Dialog.Label>
                    <form onSubmit={submit}>
                        <label class="field">
                            <span>Name</span>
                            <input
                                value={name()}
                                onInput={(e) => setName(e.currentTarget.value)}
                                placeholder="Living room"
                            />
                        </label>
                        <label class="field">
                            <span>Interval (seconds)</span>
                            <input
                                type="number"
                                min="10"
                                value={intervalSec()}
                                onInput={(e) => setIntervalSec(Number(e.currentTarget.value))}
                            />
                        </label>
                        <Show when={error()}>
                            <p class="error">{error()}</p>
                        </Show>
                        <div class="dialog-actions">
                            <Dialog.Close class="btn ghost">Cancel</Dialog.Close>
                            <button type="submit" class="btn primary" disabled={busy()}>
                                {busy() ? "Saving…" : "Save"}
                            </button>
                        </div>
                    </form>
                </Dialog.Content>
            </Dialog.Portal>
        </Dialog>
    );
}
