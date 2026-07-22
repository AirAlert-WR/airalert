/**
 * broker deploy table — the per-platform deploys `stack.ts` resolves over.
 * docker (EMQX) is the default/fallback; aws (IoT Core) is the cloud branch.
 */
import type { DeployTable } from "../../contract.ts";
import { deploy as docker } from "./docker.ts";
import { deploy as aws } from "./aws.ts";

export const table: DeployTable = { docker, aws };
