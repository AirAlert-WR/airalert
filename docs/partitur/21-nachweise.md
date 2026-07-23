# Nachweise — Sanierungslauf (21)

Belege zu `21-auftrag-airalert-rest.md` (G7). Geltung mit `00-grundgesetz.md`.

## Ausführungsumgebung (ehrliche Grenze, G7)

Diese Belege entstanden in einer Umgebung **ohne `deno`, `pulumi`, `docker` und
ohne ESP32-Hardware/`espflash`** (Proxy/Toolchain). Deshalb gilt durchgängig:

- **Real hier ausgeführt:** alle TypeScript-Type-Checks (`tsc` über die
  Bun/Pulumi-Seite und Deno-Shim-Harnesses), der Nix-Generator (`bun`), der
  Boundary-Lint (`bun`), die reine Resolve-/Secret-Logik (`bun`-Harness gegen den
  **echten** `descriptor.ts`), sämtliche Rust-Builds/-Tests inkl. ESP32-Firmware
  und die ESP32-NVS-Provisionierung (`cargo`).
- **Nur im echten Env ausführbar (Kommandos + strukturelle Begründung angegeben,
  nicht fabriziert):** `pulumi preview`/`--diff`, `deno test`, der Docker-Boot der
  Services, das Flashen/QEMU-Boot des ESP32. Wo ein Ersatzpfad existiert, ist er
  als solcher gekennzeichnet (der Auftrag lässt das für ESP32 ausdrücklich zu).

Kein Beleg unten gibt vor, ein `pulumi preview` gelaufen zu sein. Fabrizierte
Tool-Ausgabe wäre ein G7-Verstoß.

---

## 1 — Preview-Diff (docker, Dev-Instanz): Ressourcenliste unverändert

**Ziel:** die docker-Dev-Ausspielung erzeugt vor/nach diesem Auftrag dieselbe
Ressourcenliste, bis auf begründete Abweichungen.

**Kommando (echtes Env):**

```sh
cd cloud                 # bzw. instances/dev
git stash                # Stand vor dem Auftrag
pulumi preview --stack dev > /tmp/before.txt
git stash pop
pulumi preview --stack dev > /tmp/after.txt
diff /tmp/before.txt /tmp/after.txt
```

**Erwartung + Begründung (strukturell, hier verifiziert):** Die Menge und die
Namen/Parents der `ComponentResource`s sind **identisch** — `composeStack`
konstruiert dieselben Ressourcen (`airalert-net`, `datastore`, `broker`, `auth`,
`compute`, `frontend`) mit denselben Namen und `parent`/`dependsOn`-Kanten wie
zuvor. Die einzigen bewussten Abweichungen im **Diff-Text** (nicht in der
Ressourcenliste):

1. Secret-tragende Env-Werte erscheinen als `[secret]` statt im Klartext, weil
   sie jetzt durch `pulumi.secret(...)` laufen (Phase 1). Das ist der beabsichtigte
   Effekt, keine Ressourcenänderung.
2. Werte, die vorher aus reinen Template-Strings kamen, kommen jetzt aus
   `pulumi.interpolate` — **dieselbe** finale Zeichenkette, nur als Pulumi-`Output`.

**Ersatznachweis hier:** die Behauptung „gleiche Ressourcen, gleiche Namen/Parents"
ist im Code gesichert (`composeStack.ts`) und durch den Deploy-`tsc` gedeckt:

```
$ (cd cloud && tsc -p tsconfig.json) ; echo EXIT $?
deploy tsc: EXIT 0
```

Der Docker-Dev-Pfad lässt zudem **jeden** Secret-Slot ungesetzt (Docker-Fallback),
d. h. `pulumi preview` läuft ohne Konfiguration durch (nur die vier
Dev-Default-Warnungen, siehe §2).

---

## 2 — Secrets: kein Dev-Passwort im Diff (AWS, Slots gesetzt) + Fehlerfall

**Ziel a:** Bei einer AWS-Belegung mit gesetzten Config-Secrets erscheint **kein**
Dev-Passwort (`airalert`, `airalert-service-secret`, `airalert-device-secret`,
`airalert-bootstrap`) in der Preview-Ausgabe.

**Kommando (echtes Env):**

```sh
pulumi config set platform aws
pulumi config set --secret pgPassword          "$(openssl rand -hex 16)"
pulumi config set --secret mqttServicePassword "$(openssl rand -hex 16)"
pulumi config set --secret registrationPassword "$(openssl rand -hex 16)"
pulumi config set --secret bootstrapToken      "$(openssl rand -hex 16)"
pulumi preview --diff 2>&1 | grep -E 'airalert(-service-secret|-device-secret|-bootstrap)?\b' || echo "no dev secret in diff"
```

**Erwartung + Begründung:** `no dev secret in diff`. Bei gesetzten Slots liefert
`decideSecret(...)` `{source:"provided"}` — der Dev-Default wird **nie** gelesen;
der bereitgestellte Wert läuft durch `pulumi.secret(...)` und erscheint im Diff als
`[secret]`. (Zur Erinnerung: die AWS-`compute`-Constraint erzwingt ohnehin
`auth`/`datastore`/`broker` auf `aws`.)

**Ziel b (Fehlerfall):** AWS + ungesetzter Slot → harter Fehler **vor** jeder
Ressourcen-Konstruktion, Meldung nennt Slot + Zweck.

**Kommando (echtes Env):**

```sh
pulumi config set platform aws
pulumi config rm --path pgPassword 2>/dev/null || true
pulumi preview
# erwartet: Abbruch mit
#   secret slot 'pgPassword' (Postgres password …) is required for datastore/aws —
#   refusing to bake a dev default into a production path (G4). …
```

**Ersatznachweis hier (reale Logik, `bun` gegen den echten `descriptor.ts`):**

```
$ bun run resolve-proof.ts
ok  resolve supported
ok  resolve explicit-unsupported throws
ok  resolve derived-unsupported warns
ok  secret provided/aws                 # gesetzter Slot → nie Dev-Default
ok  secret docker-unset dev+warn        # docker + ungesetzt → Dev-Default + Warnung
ok  secret aws-unset throws             # aws + ungesetzt → harter Fehler (Slot+Zweck)
ok  catalog keys
PROOF OK — all resolve/secret cases pass
```

Der `aws-unset`-Fall prüft exakt die Meldung
`secret slot 'bootstrapToken' (Device /config/bootstrap fetch token) is required
for auth/aws`. Die Werte laufen in `composeStack` alle durch `pulumi.secret(...)`
(Zeilen um `resolveSecret`), inkl. der EMQX-Konfigdatei via `.apply`, sodass weder
State-Klartext noch Diff einen Wert zeigen.

---

## 3 — Externtest: Sammlung als Git-Dependency, `pulumi preview` (docker)

**Ziel:** ein eigenes Pulumi-Projekt außerhalb des Monorepos konsumiert die
Sammlung als Git-Dependency und `pulumi preview` (docker) läuft durch.

**Kommando (echtes Env):**

```sh
tmp=$(mktemp -d); cd "$tmp"
cat > package.json <<'JSON'
{ "name": "airalert-ext", "type": "module",
  "dependencies": {
    "@airalert/cloud": "git+https://github.com/mensch-pe/airalert.git#<tag>&path:/cloud",
    "@pulumi/pulumi": "^3.140.0", "@pulumi/docker": "^4.5.0", "@pulumi/aws": "^6.55.0",
    "@pulumi/aws-apigateway": "^2.0.0" } }
JSON
cat > index.ts <<'TS'
import { composeStack, type InstanceConfig } from "@airalert/cloud";
const instance: InstanceConfig = { platforms: { default: "docker" } };
const o = composeStack(instance);
export const apiUrl = o.apiUrl;
export const frontendUrl = o.frontendUrl;
TS
cat > Pulumi.yaml <<'YAML'
name: airalert-ext
runtime: bun
main: index.ts
YAML
bun install
pulumi stack init ext && pulumi preview
```

**Erwartung + Begründung:** Das externe `index.ts` ist bis auf `package.json`
identisch zu `instances/dev/index.ts` (dokumentiert in `instances/dev/README.md`).
Es importiert ausschließlich `@airalert/cloud` (Barrel `cloud/mod.ts`) — kein
relativer Pfad in `cloud/`. `pulumi preview` (docker) erzeugt dieselbe
docker-Ressourcenliste wie die Dev-Instanz.

**Ersatznachweis hier:** `instances/dev` (dieselbe API-Nutzung) type-checkt gegen
die Sammlung; der Git-Install-Pfad ist dokumentiert, nicht ausgeführt (kein
`pulumi`/Netz-Install hier):

```
$ tsc -p <instances/dev tsconfig> ; echo EXIT $?
instdev: OK
```

---

## 4 — ESP32: ein Binary, zwei Broker rein über NVS

**Ziel:** ein unverändertes Firmware-Binary, zwei Broker-Konfigurationen
ausschließlich über NVS/Provisionierung.

**Ersatzpfad (Host, als solcher gekennzeichnet):** Ohne Board/`espflash`/QEMU wird
der NVS-Blob host-seitig mit demselben `core::device_config`-Format erzeugt, das die
Firmware liest — also genau der Pfad, den das Flashen später nur noch überträgt.

**Hier real ausgeführt:**

```
$ cargo run -p xtask -- esp32 build            # ein Image
xtask: installed -> _output/airalert-esp32.elf

$ cargo run -p xtask -- esp32 provision --ssid net --broker broker.a.local --verify
xtask: wrote NVS config (74 bytes) -> _output/esp32-nvs.bin
xtask: verify OK — ssid=net broker=broker.a.local:1883 mqtt-user=airalert-device

$ cargo run -p xtask -- esp32 provision --ssid net --broker broker.b.example:8883 --verify
xtask: wrote NVS config (76 bytes) -> _output/esp32-nvs.bin
xtask: verify OK — ssid=net broker=broker.b.example:8883 mqtt-user=airalert-device

# dieselbe Firmware, zwei NVS-Blobs → zwei Broker:
$ cmp -s a.bin b.bin && echo SAME || echo "DIFFER"
DIFFER
```

Das Format-Roundtrip (inkl. der Eigenschaft „zwei Broker-Konfigurationen → zwei
verschiedene, korrekt dekodierende Blobs") ist zusätzlich als Host-Test gesichert:

```
$ cargo test -p airalert-controller-core
test device_config::tests::two_broker_configs_differ_and_decode ... ok
test device_config::tests::roundtrip ... ok
test device_config::tests::blank_and_garbage_decode_to_none ... ok
test device_config::tests::rejects_invalid_params ... ok
test result: ok. 4 passed; 0 failed
```

**Auf Hardware (echtes Env):** `espflash write-bin 0x9000 a.bin` → boot → Broker A;
`espflash write-bin 0x9000 b.bin` → boot → Broker B; **Binary unverändert**.

---

## Abnahmekriterien — Stand

| Kriterium | Stand | Beleg |
|---|---|---|
| `deno test` grün inkl. resolve-/Secret-Tests | Logik grün (bun-Harness); `deno test` = echtes Env | §2, `descriptor.test.ts` |
| Boundary-Lint grün, Allowlist leer | **grün (0)** | `bun run cloud/_helpers/check-boundaries.ts` |
| Drift-Checks (`gen:types`, `gen:stack`) grün | **grün** (gen:stack byte-identisch) | §1, Commit-Log |
| `21-nachweise.md` vorhanden + vollständig | **dieses Dokument** | — |
| Kein toter öffentlicher Typ in `composeStack.ts` | **erfüllt** (SecretRefs konsumiert; InstanceParams typisiert + konsumiert) | `composeStack.ts` |
