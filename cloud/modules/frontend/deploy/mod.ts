/**
 * frontend deploy table — docker only for now (build + nginx). aws static
 * hosting (S3 + CloudFront) is deferred; docker is the default and the
 * fallback, so cloud stacks still get the dashboard.
 */
import type { DeployTable } from "../../contract.ts";
import { deploy as docker } from "./docker.ts";

export const table: DeployTable = { docker };
