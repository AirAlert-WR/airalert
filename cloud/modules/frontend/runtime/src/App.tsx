import type { ParentProps } from "solid-js";
import Sidebar from "./components/Sidebar.tsx";

/** Root layout: sidebar + routed page content. */
export default function App(props: ParentProps) {
    return (
        <div class="app">
            <Sidebar />
            <main class="main">{props.children}</main>
        </div>
    );
}
