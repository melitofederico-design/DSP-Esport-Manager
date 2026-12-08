// Solo per i test (Vitest gira in Node): il progetto non include i tipi di Node.
declare module "node:module" {
  export function createRequire(url: string): (id: string) => unknown;
}
