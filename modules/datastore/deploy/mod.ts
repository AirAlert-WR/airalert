/**
 * datastore deploy table — the per-platform deploys `stack.ts` resolves over.
 * docker (Postgres) is the default/fallback; aws (DynamoDB) is the cloud branch.
 */
import type { DeployTable } from "../../contract.ts";
import { deploy as docker } from "./docker.ts";
import { deploy as aws } from "./aws.ts";

export const table: DeployTable = { docker, aws };
