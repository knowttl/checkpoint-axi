import { AxiError } from "axi-sdk-js";
import { ResponseDiagnostics } from "./response-diagnostics.js";

export class ResponseInvalidError extends AxiError {
  readonly diagnostics: Record<string, unknown>;

  constructor(message: string, value: unknown, paths: readonly (readonly PropertyKey[])[]) {
    super(message, "RESPONSE_INVALID", ["Check API compatibility using the bounded shape, issue paths, HTTP status and content type before retrying"]);
    const diagnostics = new ResponseDiagnostics({ text: (text) => text }, ["RESPONSE_INVALID"]);
    diagnostics.record(0, new Headers(), value);
    diagnostics.validationFailed(paths.map((path) => ({ path })));
    const { status: _status, contentType: _contentType, ...details } = diagnostics.forError(this);
    this.diagnostics = details;
  }
}

// Never format validator messages or received values: both may contain tenant data.
export function responseInvalid(message: string, value: unknown, paths: readonly (readonly PropertyKey[])[]): AxiError {
  return new ResponseInvalidError(message, value, paths);
}

export function responseErrorDetails(error: unknown, diagnostics?: ResponseDiagnostics): Record<string, unknown> {
  if (!(error instanceof AxiError)) return {};
  if (error.code === "OUTCOME_UNKNOWN") {
    const status = vendorStatus(error);
    return { ...(status === undefined ? {} : { vendorStatus: status }), ...(error.cause ? responseErrorDetails(error.cause, diagnostics) : {}) };
  }
  const own = { ...diagnostics?.forError(error), ...(error instanceof ResponseInvalidError ? error.diagnostics : {}) };
  return (error as { outcome?: unknown }).outcome === "NOT_SENT" ? { outcome: "NOT_SENT", ...own, ...responseErrorDetails(error.cause, diagnostics) } : own;
}

// The service's HTTP status on an unacknowledged write; the outcome itself stays unknown.
function vendorStatus(error: unknown): number | undefined {
  for (let current = error; current !== null && typeof current === "object"; current = (current as { cause?: unknown }).cause) {
    const status = (current as { vendorStatus?: unknown }).vendorStatus;
    if (typeof status === "number" && Number.isInteger(status) && status >= 100 && status <= 599) return status;
  }
  return undefined;
}
