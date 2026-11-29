// An Error in a snapshot has its stack, with the paths and line numbers
// of this machine. Keep only its name and message.
export const noStack = <T extends object>(status: T): T =>
  Object.fromEntries(
    Object.entries(status).map(([k, v]) => [
      k,
      v instanceof Error ? `${v.name}: ${v.message}` : v,
    ]),
  ) as T
