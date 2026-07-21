import { assert, assertEquals, assertRejects } from "jsr:@std/assert@^1.0.0";
import { ConflictError, NotFoundError } from "@airalert/shared";
import type {
    ControllerRecord,
    CreateControllerInput,
    Datastore,
    MqttCredential,
    ObjectStore,
    Services,
} from "../ports.ts";
import { addController, delController, getController, modController } from "./controllers.ts";
import { getDataForTime } from "./data.ts";
import { handleMeasurement } from "./ingest.ts";

/** In-memory Datastore fake. `failCreate` simulates a persistence failure. */
class FakeDatastore implements Datastore {
    controllers = new Map<string, ControllerRecord>();
    credentials = new Map<string, MqttCredential>();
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
        this.credentials.set(input.credential.username, input.credential);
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
        this.credentials.delete(id);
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
    upsertCredential(cred: MqttCredential) {
        this.credentials.set(cred.username, cred);
        return Promise.resolve();
    }
}

class FakeObjectStore implements ObjectStore {
    objects = new Map<string, Uint8Array>();
    ensureReady() {
        return Promise.resolve();
    }
    putConfigArchive(key: string, body: Uint8Array) {
        this.objects.set(key, body);
        return Promise.resolve(`http://minio/airalertcconfigbucket/${key}`);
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

function fakeServices(): { svc: Services; ds: FakeDatastore; os: FakeObjectStore } {
    const ds = new FakeDatastore();
    const os = new FakeObjectStore();
    return {
        ds,
        os,
        svc: { datastore: ds, objectStore: os, deviceMqtt: { host: "localhost", port: 1883, useTls: false } },
    };
}

Deno.test("addController: persists record + credential + uploads archive", async () => {
    const { svc, ds, os } = fakeServices();
    const id = await addController(svc, { name: "Living room", interval: 15 }, 1000);
    assertEquals(id, "controller-1000");
    assertEquals(ds.controllers.get(id)?.name, "Living room");
    assertEquals(ds.credentials.get(id)?.kind, "controller");
    assert(os.objects.has("devices/controller-1000.zip"));
});

Deno.test("addController: rolls back the uploaded archive and maps to ConflictError", async () => {
    const { svc, ds, os } = fakeServices();
    ds.failCreate = true;
    await assertRejects(
        () => addController(svc, { name: "x", interval: 10 }, 2000),
        ConflictError,
    );
    assertEquals(os.objects.size, 0); // archive rolled back
});

Deno.test("getController / modController / delController honour existence", async () => {
    const { svc, ds } = fakeServices();
    await assertRejects(() => getController(svc, "nope"), NotFoundError);
    await assertRejects(() => modController(svc, "nope", { name: "a", interval: 10 }), NotFoundError);

    const id = await addController(svc, { name: "A", interval: 10 }, 3000);
    await modController(svc, id, { name: "B", interval: 20 });
    assertEquals(ds.controllers.get(id)?.name, "B");
    assertEquals(ds.controllers.get(id)?.interval, 20);

    await delController(svc, id);
    assertEquals(ds.controllers.has(id), false);
    assertEquals(ds.credentials.has(id), false);
});

Deno.test("handleMeasurement: authorize, validate, store, report interval", async () => {
    const { svc, ds } = fakeServices();
    const good = { pm2_5: 12, pm10: 20, co2: 800, temperature: 21, humidity: 45 };

    // Unregistered controller -> ignored.
    assertEquals((await handleMeasurement(ds, "ghost", good)).stored, false);

    const id = await addController(svc, { name: "A", interval: 25 }, 4000);
    const res = await handleMeasurement(ds, id, good);
    assertEquals(res.stored, true);
    assertEquals(res.retriggerAfterSec, 25);
    assertEquals(ds.measurements.length, 1);

    // Invalid payload -> not stored.
    assertEquals((await handleMeasurement(ds, id, { pm2_5: "oops" })).stored, false);
});
