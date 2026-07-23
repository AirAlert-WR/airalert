/**
 * Bundle the AWS Lambda entrypoints for the Node.js Lambda runtime.
 *
 * Run before `pulumi up` on the aws platform:  deno task build:aws
 *
 * Uses the repo's deno.json import map (so `@airalert/*` and the aws-sdk
 * specifiers resolve exactly as at dev time) and writes ESM bundles the Pulumi
 * program picks up as `_output/aws/<name>/index.mjs`.
 */
import * as esbuild from "npm:esbuild@^0.24.0";
import { denoPlugins } from "jsr:@luca/esbuild-deno-loader@^0.11.0";
import { fileURLToPath } from "node:url";

const here = new URL(".", import.meta.url);
// The workspace-root deno.json (3 levels up: aws -> runtime -> cloud -> repo):
// the deno loader resolves the members (shared owns zod; cloud owns core +
// aws-sdk) from the root. The bundle lands in cloud/_output/aws (2 up), which
// the aws deploy references relative to cloud/.
const configPath = fileURLToPath(new URL("../../../deno.json", here));

for (const name of ["api", "ingest"] as const) {
    await esbuild.build({
        plugins: [...denoPlugins({ configPath })],
        entryPoints: [fileURLToPath(new URL(`${name}.ts`, here))],
        outfile: fileURLToPath(new URL(`../../_output/aws/${name}/index.mjs`, here)),
        bundle: true,
        format: "esm",
        platform: "node",
        target: "node20",
        // The Node 20 Lambda runtime ships aws-sdk v3; keep it out of the bundle.
        external: ["@aws-sdk/*"],
    });
    console.log(`✓ bundled cloud/runtime/aws/${name}.ts -> _output/aws/${name}/index.mjs`);
}

await esbuild.stop();
