export type SamErrorCode = "parse" | "empty_input" | "unknown";
export declare class SamError extends Error {
    readonly code: SamErrorCode;
    readonly position?: number;
    constructor(code: SamErrorCode, message: string, position?: number);
    static parse(position: number, message: string): SamError;
    static emptyInput(): SamError;
    static unknown(message: string): SamError;
}
