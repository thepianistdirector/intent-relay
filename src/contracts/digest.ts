import { createHash } from "node:crypto";
import type { JsonValue, OperationContract, ProposedAction } from "./types.js";

function normalizeJson(value: unknown): JsonValue {
  if (value === null) {
    return null;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) {
      throw new TypeError("Canonical JSON does not allow NaN or Infinity");
    }
    return Object.is(value, -0) ? 0 : value;
  }
  if (typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (Array.isArray(value)) {
    return value.map((item) => normalizeJson(item));
  }
  if (typeof value !== "object") {
    throw new TypeError(`Canonical JSON does not allow value of type ${typeof value}`);
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError("Canonical JSON only allows plain objects, arrays, and JSON primitives");
  }
  const sorted = Object.create(null) as Record<string, JsonValue>;
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record).sort()) {
    const entry = record[key];
    if (entry === undefined) {
      throw new TypeError(`Canonical JSON does not allow undefined at key "${key}"`);
    }
    sorted[key] = normalizeJson(entry);
  }
  return sorted;
}

export function canonicalizeJson(value: JsonValue): string {
  return JSON.stringify(normalizeJson(value));
}

export function computeActionDigest(
  contract: OperationContract,
  action: ProposedAction,
): string {
  const canonicalPayload = canonicalizeJson({
    contract: {
      id: contract.id,
      version: contract.version,
      service: contract.service,
      reversibility: contract.reversibility,
      requiredPermissions: [...new Set(contract.requiredPermissions)].sort(),
      requiredPreconditions: [...new Set(contract.requiredPreconditions)].sort(),
    },
    action: {
      operationId: action.operationId,
      target: {
        service: action.target.service,
        resourceType: action.target.resourceType,
        resourceId: action.target.resourceId,
      },
      args: action.args,
      preconditions: action.preconditions,
    },
  });

  const hash = createHash("sha256").update(canonicalPayload, "utf8").digest("hex");
  return `sha256:${hash}`;
}
