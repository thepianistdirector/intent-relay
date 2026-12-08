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
    // Only own enumerable indices 0..length-1 plus `length`: no holes, no named or symbol keys.
    const ownKeys = Reflect.ownKeys(value);
    const items: JsonValue[] = [];
    for (let index = 0; index < value.length; index += 1) {
      if (!Object.prototype.propertyIsEnumerable.call(value, index)) {
        throw new TypeError(`Canonical JSON does not allow sparse arrays (hole at index ${index})`);
      }
      items.push(normalizeJson(value[index]));
    }
    if (ownKeys.length !== value.length + 1) {
      throw new TypeError("Canonical JSON does not allow extra keys on arrays");
    }
    return items;
  }
  if (typeof value !== "object") {
    throw new TypeError(`Canonical JSON does not allow value of type ${typeof value}`);
  }
  const proto = Object.getPrototypeOf(value) as unknown;
  if (proto !== Object.prototype && proto !== null) {
    throw new TypeError("Canonical JSON only allows plain objects, arrays, and JSON primitives");
  }
  // Every own key must be an enumerable string key, so nothing the caller can read escapes the digest.
  for (const key of Reflect.ownKeys(value)) {
    if (typeof key === "symbol" || !Object.prototype.propertyIsEnumerable.call(value, key)) {
      throw new TypeError(`Canonical JSON does not allow symbol or non-enumerable key ${String(key)}`);
    }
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
