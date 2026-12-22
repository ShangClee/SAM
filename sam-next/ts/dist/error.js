export class SamError extends Error {
    code;
    position;
    constructor(code, message, position) {
        super(position !== undefined
            ? `${code} error at position ${position}: ${message}`
            : `${code} error: ${message}`);
        this.name = "SamError";
        this.code = code;
        this.position = position;
    }
    static parse(position, message) {
        return new SamError("parse", message, position);
    }
    static emptyInput() {
        return new SamError("empty_input", "Input produced no phonemes or audio");
    }
    static unknown(message) {
        return new SamError("unknown", message);
    }
}
