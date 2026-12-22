declare module "node:fs" {
  export function writeFileSync(path: string, data: Uint8Array | string): void;
}

declare module "node:path" {
  export function resolve(...paths: string[]): string;
}

declare const process: {
  argv: string[];
  exitCode?: number;
};
