export type FaultMode = "fail_before_apply" | "fail_after_apply";

export class ProviderFaultError extends Error {
  readonly service: string;
  readonly operation: string;
  readonly phase: FaultMode;

  constructor(service: string, operation: string, phase: FaultMode) {
    super(
      phase === "fail_before_apply"
        ? `Synthetic fault on ${service}.${operation}: failed before applying effect`
        : `Synthetic fault on ${service}.${operation}: response lost after applying effect (ambiguous)`,
    );
    this.name = "ProviderFaultError";
    this.service = service;
    this.operation = operation;
    this.phase = phase;
  }
}

export class FaultInjector<M extends string> {
  private readonly queues = new Map<M, FaultMode[]>();

  injectNextFault(method: M, mode: FaultMode): void {
    const existing = this.queues.get(method) ?? [];
    existing.push(mode);
    this.queues.set(method, existing);
  }

  consumeFault(method: M): FaultMode | undefined {
    const existing = this.queues.get(method);
    if (!existing || existing.length === 0) {
      return undefined;
    }
    return existing.shift();
  }
}
