export default function About() {
    return (
        <section>
            <header class="page-head">
                <h1>About</h1>
            </header>
            <div class="panel prose">
                <p>
                    <strong>AirAlert</strong> measures air quality with Raspberry-Pi controllers
                    that publish over MQTT to a provider-neutral cloud, deployed by Pulumi to any
                    target (self-hosted Docker or AWS).
                </p>
                <p class="muted">
                    This dashboard is built with SolidJS, Vite, Kobalte and Corvu — running on Deno,
                    like the rest of the stack. Domain types come from the shared single source of
                    truth, validated in the browser with the same Zod schemas the cloud uses.
                </p>
            </div>
        </section>
    );
}
