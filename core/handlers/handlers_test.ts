import { assert, assertEquals, assertRejects } from "jsr:@std/assert@^1.0.0";
import { ConflictError, NotFoundError } from "@airalert/shared";
import type {
    ControllerRecord,
    CreateControllerInput,
    Datastore,
    DeviceProvisioner,
    ObjectStore,
    ProvisionResult,
    Services,
} from "../ports.ts";
import { addController, delController, getController, modController } from "./controllers.ts";
import { handleMeasurement } from "./ingest.ts";

/** In-memory Datastore fake. `failCreate` simulates a persistence failure. */
class FakeDatastore implements Datastore {
    controllers = new Map<string, ControllerRecord>();
    measurements: { id: string; data: Record<string, number | undefined> }[] = [];
    failCreate = false;

    init() {
        return Promise.resolve();
    }
    listControllerIds() {
        return Promise.resolve([...this.controllers.keys()].sort());
    }
    getController(id: string) {
        return Promise.resolve(this.controllers.get(id) ?? null);
    }
    hasController(id: string) {
        return Promise.resolve(this.controllers.has(id));
    }
    createController(input: CreateControllerInput) {
        if (this.failCreate) return Promise.reject(new Error("duplicate key value"));
        this.controllers.set(input.id, {
            id: input.id,
            name: input.name,
            interval: input.interval,
            configUrl: input.configUrl,
        });
        return Promise.resolve();
    }
    updateControllerSettings(id: string, s: { name: string; interval: number }) {
        const c = this.controllers.get(id);
        if (!c) return Promise.resolve(false);
        this.controllers.set(id, { ...c, ...s });
        return Promise.resolve(true);
    }
    deleteController(id: string) {
        this.controllers.delete(id);
        return Promise.resolve();
    }
    insertMeasurement(id: string, data: Record<string, number | undefined>) {
        this.measurements.push({ id, data });
        return Promise.resolve();
    }
    queryMeasurements() {
        return Promise.resolve([]);
    }
    getInterval(id: string) {
        return Promise.resolve(this.controllers.get(id)?.interval ?? null);
    }
}

class FakeObjectStore implements ObjectStore {
    objects = new Map<string, Uint8Array>();
    ensureReady() {
        return Promise.resolve();
    }
    putConfigArchive(key: string, body: Uint8Array) {
        this.objects.set(key, body);
        return Promise.resolve(`http://store/airalertcconfigbucket/${key}`);
    }
    deleteObject(key: string) {
        this.objects.delete(key);
        return Promise.resolve();
    }
    keyFromUrl(url: string) {
        const m = url.match(/airalertcconfigbucket\/(.+)$/);
        return m ? m[1] : null;
    }
}

class FakeProvisioner implements DeviceProvisioner {
    provisioned = new Set<string>();
    provision(id: string): Promise<ProvisionResult> {
        this.provisioned.add(id);
        return Promise.resolve({ configArchive: new TextEncoder().encode(`config-for-${id}`) });
    }
    deprovision(id: string): Promise<void> {
        this.provisioned.delete(id);
        return Promise.resolve();
    }
}

function fake() {
    const ds = new FakeDatastore();
    const os = new FakeObjectStore();
    const prov = new FakeProvisioner();
    const svc: Services = { datastore: ds, objectStore: os, provisioner: prov };
    return { ds, os, prov, svc };
}

Deno.test("addController: provisions, uploads archive, persists metadata", async () => {
    const { svc, ds, os, prov } = fake();
    const id = await addController(svc, { name: "Living room", interval: 15 }, 1000);
    assertEquals(id, "controller-1000");
    assertEquals(ds.controllers.get(id)?.name, "Living room");
    assert(os.objects.has("devices/controller-1000.zip"));
    assert(prov.provisioned.has(id));
});

Deno.test("addController: rolls back archive + provisioning, maps to ConflictError", async () => {
    const { svc, os, prov } = fake();
    (svc.datastore as FakeDatastore).failCreate = true;
    await assertRejects(() => addController(svc, { name: "x", interval: 10 }, 2000), ConflictError);
    assertEquals(os.objects.size, 0);
    assertEquals(prov.provisioned.size, 0);
});

Deno.test("getController / modController / delController honour existence", async () => {
    const { svc, ds, prov } = fake();
    await assertRejects(() => getController(svc, "nope"), NotFoundError);
    await assertRejects(() => modController(svc, "nope", { name: "a", interval: 10 }), NotFoundError);

    const id = await addController(svc, { name: "A", interval: 10 }, 3000);
    await modController(svc, id, { name: "B", interval: 20 });
    assertEquals(ds.controllers.get(id)?.interval, 20);

    await delController(svc, id);
    assertEquals(ds.controllers.has(id), false);
    assertEquals(prov.provisioned.has(id), false); // deprovisioned
});

Deno.test("handleMeasurement: authorize, validate, store, report interval", async () => {
    const { svc, ds } = fake();
    const good = { pm2_5: 12, pm10: 20, co2: 800, temperature: 21, humidity: 45 };
    assertEquals((await handleMeasurement(ds, "ghost", good)).stored, false);

    const id = await addController(svc, { name: "A", interval: 25 }, 4000);
    const res = await handleMeasurement(ds, id, good);
    assertEquals(res.stored, true);
    assertEquals(res.retriggerAfterSec, 25);
    assertEquals(ds.measurements.length, 1);
    assertEquals((await handleMeasurement(ds, id, { pm2_5: "oops" })).stored, false);
});
