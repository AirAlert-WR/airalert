import { A } from "@solidjs/router";
import { Show } from "solid-js";
import { auth } from "../auth.ts";

export default function Sidebar() {
    return (
        <aside class="sidebar">
            <div class="brand">
                <span class="logo">◈</span> AirAlert
            </div>
            <nav class="nav">
                <A href="/" end class="nav-link">Controllers</A>
                <A href="/analytics" class="nav-link">Analytics</A>
                <A href="/about" class="nav-link">About</A>
            </nav>
            <div class="sidebar-foot">
                <Show
                    when={auth.enabled}
                    fallback={<span class="muted small">auth disabled</span>}
                >
                    <Show
                        when={auth.isAuthenticated()}
                        fallback={
                            <button class="btn ghost sm" onClick={() => auth.login()}>
                                Sign in
                            </button>
                        }
                    >
                        <button class="btn ghost sm" onClick={() => auth.logout()}>
                            Sign out
                        </button>
                    </Show>
                </Show>
            </div>
        </aside>
    );
}
