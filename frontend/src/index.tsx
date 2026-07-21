import { render } from "solid-js/web";
import { Route, Router } from "@solidjs/router";
import App from "./App.tsx";
import Controllers from "./pages/Controllers.tsx";
import Analytics from "./pages/Analytics.tsx";
import About from "./pages/About.tsx";
import { auth } from "./auth.ts";
import "./styles.css";

async function boot() {
    // Complete an OIDC redirect if we came back from the identity provider.
    if (auth.enabled) {
        await auth.handleRedirect().catch((e) => console.error("Auth redirect failed:", e));
    }
    render(
        () => (
            <Router root={App}>
                <Route path="/" component={Controllers} />
                <Route path="/analytics" component={Analytics} />
                <Route path="/about" component={About} />
            </Router>
        ),
        document.getElementById("root")!,
    );
}

boot();
