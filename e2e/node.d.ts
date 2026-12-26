declare const process: { env: Record<string, string | undefined>; argv: string[] }

interface ImportMeta {
  readonly url: string
}

declare module 'node:fs' {
  export function existsSync(path: string): boolean
  export function readFileSync(path: string, encoding: 'utf8'): string
  export function readFileSync(path: string): NodeBuffer
  export function writeFileSync(path: string, data: string | Uint8Array, options?: { mode?: number }): void
  export function appendFileSync(path: string, data: string): void
  export function mkdirSync(path: string, options?: { recursive?: boolean }): void
  export function readdirSync(path: string): string[]
  export function rmSync(path: string, options?: { recursive?: boolean; force?: boolean }): void
}

declare module 'node:path' {
  export function join(...parts: string[]): string
  export function dirname(path: string): string
  export function basename(path: string): string
}

declare module 'node:os' {
  export function homedir(): string
}

declare module 'node:url' {
  export function fileURLToPath(url: URL): string
}

declare module 'node:child_process' {
  export function execFileSync(file: string, args: string[], options?: { stdio?: 'inherit' | 'pipe' }): unknown
}

declare module 'node:zlib' {
  export function gzipSync(data: string): Uint8Array
}

type NodeBuffer = Uint8Array & { toString(encoding?: 'latin1' | 'utf8' | 'base64'): string }
declare const Buffer: {
  from(data: Uint8Array | string, encoding?: 'latin1' | 'utf8' | 'base64'): NodeBuffer
  alloc(size: number): NodeBuffer
}
