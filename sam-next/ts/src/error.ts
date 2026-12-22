export type SamErrorCode = "parse" | "empty_input" | "unknown";

export class SamError extends Error {
  readonly code: SamErrorCode;
  readonly position?: number;

  constructor(code: SamErrorCode, message: string, position?: number) {
    super(
      position !== undefined
        ? `${code} error at position ${position}: ${message}`
        : `${code} error: ${message}`,
    );
    this.name = "SamError";
    this.code = code;
    this.position = position;
  }

  static parse(position: number, message: string): SamError {
    return new SamError("parse", message, position);
  }

  static emptyInput(): SamError {
    return new SamError("empty_input", "Input produced no phonemes or audio");
  }

  static unknown(message: string): SamError {
    return new SamError("unknown", message);
  }
}
