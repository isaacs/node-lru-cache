// Make a status object safe for a snapshot:
// - An Error has its stack, with the paths and line numbers of this
//   machine. Keep only its name and message.
// - The cache object has many fields that are not part of the status,
//   and its printed form is not the same in each Node version. Keep
//   only its string form.
// - A Promise prints with internal fields in some Node versions. Keep
//   only a marker.
export const cleanStatus = <T extends object>(status: T): T =>
  Object.fromEntries(
    Object.entries(status).map(([k, v]) => [
      k,
      v instanceof Error ? `${v.name}: ${v.message}`
      : v instanceof Promise ? '[Promise]'
      : k === 'cache' ? String(v)
      : v,
    ]),
  ) as T
