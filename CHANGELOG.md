# cringe lorg

## 11.6

- Add the `staleFetchTimeout` option. When a `fetch()` refreshes
  an entry that has a stale value, and the `fetchMethod` does not
  settle in that many ms, the `fetch()` resolves to the stale
  value. The `fetchMethod` continues, and updates the cache when
  it resolves.
- The constructor throws a `TypeError` if `maxEntrySize` is larger
  than `maxSize`.
- `rkeys()`, `rvalues()`, `rentries()`, and `rforEach()` do not
  stop after the first entry when the caller calls `get()` or
  `set()` with the current key.
- A `fetch()` with a signal that is already aborted, and a
  `fetchMethod` that returns a value synchronously, puts the
  value in the cache with `allowStaleOnFetchAbort`. With
  `ignoreFetchAbort` also set, the key no longer stays pending.
- Iteration visits each entry one time. A `get()` of each key
  during `keys()`, `entries()`, `forEach()`, and the others no
  longer loops forever, and a `delete()` of the current key no
  longer makes the walk visit a remaining key again.
- A pending `fetch()` has no ttl. The ttl of the value starts
  when the `fetchMethod` resolves, also with `noUpdateTTL` if
  the entry has no old value. `ttlAutopurge` and `purgeStale()`
  no longer abort a `fetchMethod` that takes longer than the
  ttl.
- When the old value of an entry expires during a `fetch()`,
  `ttlAutopurge` and `purgeStale()` remove only the old value,
  with the dispose reason `'expire'`. The fetch continues.
- `find()` uses the `allowStale` option that the caller passes.
  It no longer uses the `allowStale` setting of the cache to
  select the entries that it visits.
- `load()` keeps the age of an entry that has a `start` of `0`.
- With `ttlAutopurge`, an entry that has a `start` in the past,
  such as one from `load()`, is removed when its remaining ttl
  ends. The timer no longer waits for the full `ttl`.
- `find()` returns the value that the callback matched when the
  callback removes or replaces that entry. It no longer returns
  a different value, or `undefined`.

## 11.5.3

- Build the minified `react-native` bundles that the `exports`
  of 11.5.3 point to.
- `load()` does not change the entries of the dump, so the same
  dump can be loaded more than one time.
- `set()` with the same value updates the size of the entry.
- `set()`, `get()`, `has()`, `peek()`, `memo()`, `fetch()`, and
  `forceFetch()` do not write to the options object. A frozen
  options object works, and an options object used for more than
  one call does not share a status object.
- `ttlAutopurge` works with a `ttl` above 2^31-1 ms, and sets a
  new timer if the timer fires when the age is equal to the
  `ttl`.
- `backgroundFetchSize` must be a nonnegative integer.
- `set()` works for a Promise value that has its own
  `hasOwnProperty` property.
- Disposal fixes:
  - `dispose()` and `disposeAfter()` fire for the previous value
    when an entry is removed during a background refresh.
  - `disposeAfter()` fires for an evicted entry before `set()`
    returns, also with `noDisposeOnSet`.
  - `pop()` returns a falsy previous value, such as `0`, when a
    refresh of the entry is pending.
- Fetch fixes:
  - The abort listener on the `signal` of the caller is removed
    when the fetch settles, so a long-lived signal no longer
    keeps each fetched value in memory.
  - A `signal` that is already aborted aborts the fetch. Before,
    the fetch ignored it.
  - `set()` over a pending fetch aborts the fetch, also with
    `noDisposeOnSet`.
  - With `allowStaleOnFetchAbort`, a `fetchMethod` that rejects
    after the abort no longer leaves a settled promise in the
    cache. The next `fetch()` calls the `fetchMethod` again.
  - A `fetchMethod` that returns `undefined` synchronously
    settles the `fetch()`. Before, it stayed pending.
  - With `ignoreFetchAbort` and `allowStaleOnFetchRejection` or
    `noDeleteOnFetchRejection`, an aborted fetch of a missing key
    that resolves to `undefined` no longer leaves an entry with
    no value.
- Tests use [ubq](https://ubq.dev) in place of tap.

## 11.5

- Add `backgroundFetchSize` option, defaulting to 1, to set an
  effective size for provisional background fetch objects while
  in flight, if they do not shadow an existing stale entry.

## 11.4

- Add `cache` property to status objects, in order to
  differentiate which cache is emitting the metric or trace.
- Several small bugs regarding fetch behavior edge cases.
  - `onInsert` does not fire for background fetch internal
    promises.
  - `dispose()` and `disposeAfter()` now fire for the stale
    value left behind when an in-process background fetch is
    pre-empted by eviction.
  - `fetchMethod` that returns a non-Promise value is handled
    correctly.
  - No `Error` is created, or `abort()` signaled, when a
    background fetch promise is resolved. (Presumably the
    implementation is done by that point.)

## 11.3

- Add observability features, expand the coverage of
  `LRUCache.Status` objects.

## 11.2

- Add the `perf` option to specify `performance`, `Date`, or any
  other object with a `now()` method that returns a number.

## 11.1

- Add the `onInsert` method

## 11.0

- Drop support for node less than v20

## 10.4

- Accidental minor update, should've been patch.

## 10.3

- add `forceFetch()` method
- set `disposeReason` to `'expire'` when it's the result of a TTL
  expiration, or `'fetch'` when it's the result of an aborted
  or `undefined`-returning `fetch()`
- add `memo()` method

## 10.2

- types: implement the `Map<K, V>` interface

## 10.1

- add `cache.info(key)` to get value as well as ttl and size
  information.

## 10.0

- `cache.fetch()` return type is now `Promise<V | undefined>`
  instead of `Promise<V | void>`. This is an irrelevant change
  practically speaking, but can require changes for TypeScript
  users.

## 9.1

- `cache.set(key, undefined)` is now an alias for
  `cache.delete(key)`

## 9.0

- Use named export only, no default export.
- Bring back minimal polyfill. If this polyfill ends up being
  used, then a warning is printed, as it is not safe for use
  outside of LRUCache.

## 8.0

- The `fetchContext` option was renamed to `context`, and may no
  longer be set on the cache instance itself.
- Rewritten in TypeScript, so pretty much all the types moved
  around a lot.
- The AbortController/AbortSignal polyfill is removed. For this
  reason, **Node version 16.14.0 or higher is now required**.
- Internal properties were moved to actual private class
  properties.
- Keys and values must not be `null` or `undefined`.
- Minified export available at `'lru-cache/min'`, for both CJS
  and MJS builds.

## 7.18

- Add support for internal state investigation through the use of
  a `status` option to `has()`, `set()`, `get()`, and `fetch()`.

## 7.17

- Add `signal` option for `fetch` to pass a user-supplied
  AbortSignal
- Add `ignoreFetchAbort` and `allowStaleOnFetchAbort` options

## 7.16.2

- Fail fetch() promises when they are aborted

## 7.16

- Add `allowStaleOnFetchRejection` option

## 7.15

- Provide both ESM and CommonJS exports

## 7.14

- Add `maxEntrySize` option to prevent caching items above a
  given calculated size.

## 7.13

- Add `forceRefresh` option to trigger a call to the
  `fetchMethod` even if the item is found in cache, and not
  older than its `ttl`.

## 7.12

- Add `fetchContext` option to provide additional information to
  the `fetchMethod`
- 7.12.1: Fix bug where adding an item with size greater than
  `maxSize` would cause bizarre behavior.

## 7.11

- Add 'noDeleteOnStaleGet' option, to suppress behavior where a
  `get()` of a stale item would remove it from the cache.

## 7.10

- Add `noDeleteOnFetchRejection` option, to suppress behavior
  where a failed `fetch` will delete a previous stale value.
- Ship types along with the package, rather than relying on
  out of date types coming from DefinitelyTyped.

## 7.9

- Better AbortController polyfill, supporting
  `signal.addEventListener('abort')` and `signal.onabort`.
- (7.9.1) Drop item from cache instead of crashing with an
  `unhandledRejection` when the `fetchMethod` throws an error or
  returns a rejected Promise.

## 7.8

- add `updateAgeOnHas` option
- warnings sent to `console.error` if `process.emitWarning` unavailable

## 7.7

- fetch: provide options and abort signal

## 7.6

- add cache.getRemainingTTL(key)
- Add async cache.fetch() method, fetchMethod option
- Allow unbounded storage if maxSize or ttl set

## 7.5

- defend against mutation while iterating
- Add rentries, rkeys, rvalues
- remove bundler and unnecessary package.json fields

## 7.4

- Add browser optimized webpack bundle, exposed as `'lru-cache/browser'`
- Track size of compiled bundle in CI ([@SuperOleg39](https://github.com/SuperOleg39))
- Add `noUpdateTTL` option for `set()`

## 7.3

- Add `disposeAfter()`
- `set()` returns the cache object
- `delete()` returns boolean indicating whether anything was deleted

## 7.2

- Add reason to dispose() calls.

## 7.1

- Add `ttlResolution` option
- Add `ttlAutopurge` option

## 7.0 - 2022-02

This library changed to a different algorithm and internal data structure
in version 7, yielding significantly better performance, albeit with
some subtle changes as a result.

If you were relying on the internals of LRUCache in version 6 or before, it
probably will not work in version 7 and above.

### Specific API Changes

For the most part, the feature set has been maintained as much as possible.

However, some other cleanup and refactoring changes were made in v7 as
well.

- The `set()`, `get()`, and `has()` functions take options objects
  instead of positional booleans/integers for optional parameters.
- `size` can be set explicitly on `set()`.
- `cache.length` was renamed to the more fitting `cache.size`.
- Deprecations:
  - `stale` option -> `allowStale`
  - `maxAge` option -> `ttl`
  - `length` option -> `sizeCalculation`
  - `length` property -> `size`
  - `del()` method -> `delete()`
  - `prune()` method -> `purgeStale()`
  - `reset()` method -> `clear()`
- The objects used by `cache.load()` and `cache.dump()` are incompatible
  with previous versions.
- `max` and `maxSize` are now two separate options. (Previously, they were
  a single `max` option, which would be based on either count or computed
  size.)
- The function assigned to the `dispose` option is now expected to have signature
  `(value, key, reason)` rather than `(key, value)`, reversing the order of
  `value` and `key`.

## v6 - 2020-07

- Drop support for node v8 and earlier

## v5 - 2018-11

- Add updateAgeOnGet option
- Guards around setting max/maxAge to non-numbers
- Use classes, drop support for old nodes

## v4 - 2015-12

- Improve performance
- add noDisposeOnSet option
- feat(prune): allow users to proactively prune old entries
- Use Symbols for private members
- Add maxAge setter/getter

## v3 - 2015-11

- Add cache.rforEach
- Allow non-string keys

## v2 - 2012-08

- add cache.pop()
- add cache.peek()
- add cache.keys()
- add cache.values()
- fix memory leak
- add `stale` option to return stale values before deleting
- use null-prototype object to avoid hazards
- make options argument an object

## v1 - 2010-05

- initial implementation
