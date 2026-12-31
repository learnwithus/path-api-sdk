# Path SDK

Path SDK connects course websites to the Path learner API. This repository publishes the JavaScript
package `@vch-lt/path` and Composer package `vch-lt/path` from the same source commit and version tag.

## Shared contract

Both languages expose the same primary operations:

- `getLearnerState()` returns `user`, `course`, `milestones`, and `progress` at the state root.
- `checkAuth()` returns the authenticated user or `null`.
- The authenticated user's read-only course attributes are at `user.attributes`.
- Learner-store data is fetched separately and only when requested.
- Progress is looked up by milestone slug with `getProgress(state, slug)`.
- A milestone's `type` is a Path data-field type (`text`, `textarea`, `number`, `date`, `datetime`,
  `boolean`, `select`, `multiselect`, `text_array`, `object`, `object_array`) or `completion`, which
  records no value. Path reports each milestone's `valueType`, the JSON shape of its value (`string`,
  `number`, `boolean`, `string[]`, `object`, or `object[]`; null for `completion`). A `select` or
  `multiselect` milestone lists its choices in `options`.
- An `object` milestone records a group of named values, and an `object_array` milestone a list of
  such groups. Their `fields` list each field's `key`, `label`, Path `fieldType`, and `valueType`.
  `fields` is null for other types.
- A progress submission can carry an optional flag: a `level` (`info`, `warning`, or `critical`) and
  a `message` that Path shows to course staff on the learner. Each progress record's `flag` is that
  flag or null. Every submission replaces the previous one, so a submission without a flag clears
  it. See [Milestone flags](#milestone-flags).

The Path wire response places `attributes` at its root. Each SDK moves those values onto the
authenticated user. If any learner-state request, authorization, server, network, decoding, or
response-shape error occurs, the read resolves to this stable logged-out state:

```text
user = null
course = null
milestones = []
progress = []
```

Progress, learner-store, and logout operations are strict and report errors. Applications that
redirect when `user` is null will therefore also redirect during a Path outage.

## Milestone flags

A flag tells course staff that something about a learner's progress needs attention, such as
repeated failed attempts or an answer to follow up on. It does not affect completion: a flagged
milestone can be complete or incomplete. Path shows flags on the learner's detail page and counts
them in the learner table, where staff can also add, edit, or remove them.

| Field     | Value                                                   |
| --------- | ------------------------------------------------------- |
| `level`   | `info`, `warning`, or `critical`                        |
| `message` | Free text, 1–500 characters after Path trims whitespace |

Path rejects a submission whose flag has another level, an empty or too-long message, or extra
keys.

A flag belongs to the latest progress record for the milestone, not to the milestone itself. Each
submission records a new value, completeness, and flag together, so:

- A submission without a flag, including one that passes a bare value, clears the flag.
- That includes a flag staff added or edited in Path. To keep a flag across submissions, read it
  from the current progress record and send it again.
- Clearing a flag never needs a separate call: submit without one.

Flags require Path 0.12.0 or later.

## Guides

- [JavaScript and TypeScript](docs/typescript.md)
- [PHP](docs/php.md)
- [Craft CMS](docs/craft.md)
- [Development and release validation](docs/development.md)
- [Changelog](CHANGELOG.md)

After login, Path redirects the learner back with a one-time `?path-code=`, which the SDK exchanges for
a token that only works for that course. The SDK also still accepts the raw `?path-token=` callback
of older Path servers. It does not implement the pending PKCE registration/activity API; that
protocol requires a later breaking SDK release.
