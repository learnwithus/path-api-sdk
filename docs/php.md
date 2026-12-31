# PHP

Install the Composer package:

```bash
composer require vch-lt/path
```

The package requires PHP 8.1 or newer and Guzzle 7. It accepts PSR-18 HTTP clients and PSR-17
request/stream factories, so the defaults can be replaced.

```php
use VchLt\Path\Dto\MilestoneFlag;
use VchLt\Path\Dto\ProgressSubmission;
use VchLt\Path\PathClient;
use VchLt\Path\PathConfig;
use VchLt\Path\Token\MemoryTokenStorage;

$tokens = new MemoryTokenStorage($_COOKIE['path_bearer_token'] ?? null);
$path = new PathClient(
    new PathConfig(
        courseId: $_ENV['PATH_COURSE_ID'],
        courseUrl: $_ENV['PATH_COURSE_URL'],
        pathUrl: $_ENV['PATH_URL'] ?? 'https://path.vchlearn.ca',
    ),
    tokenStorage: $tokens,
);

$state = $path->getLearnerState();
$user = $path->checkAuth();
$record = $path->getProgress($state, 'module-one');

$path->submitProgress('module-one');
$path->submitProgress(
    'reflection',
    ProgressSubmission::withData('Draft', complete: false),
);
$path->submitProgress(
    'attended-orientation',
    ProgressSubmission::completion(false),
);
$path->submitProgress(
    'quiz-1',
    ProgressSubmission::withData(40, complete: false, flag: new MilestoneFlag(
        MilestoneFlag::LEVEL_WARNING,
        'Failed 3 attempts',
    )),
);
```

`LearnerState` exposes readonly `user`, `course`, `milestones`, and `progress` properties.
`AuthenticatedUser` adds readonly `attributes`. See the [shared contract](../README.md) for the
logged-out failure behavior.

## Methods

- `getLearnerState(): LearnerState`
- `checkAuth(): ?AuthenticatedUser`
- `getLoginUrl(?string $callbackUrl = null): string`
- `exchangeLoginCode(string $code): void`
- `submitProgress(string $milestoneSlug, mixed $input = null): Progress`
- `getLearnerStore(): array`
- `updateLearnerStore(array $values): array`
- `logout(): void`
- `getProgress(LearnerState $state, string $milestoneSlug): ?Progress`

After login, Path returns the learner with a one-time `path-code` query parameter. Pass it to
`exchangeLoginCode()`, which saves the learner's token in the token storage, then save the token in
your cookie and redirect to the same URL without the code. A code works once. The Craft module does
this for you.

```php
$code = $_GET['path-code'] ?? null;
if (is_string($code) && $code !== '') {
    try {
        $path->exchangeLoginCode($code);
        setcookie('path_bearer_token', $tokens->getToken(), [
            'path' => '/',
            'samesite' => 'Lax',
            'secure' => true,
        ]);
    } catch (PathException $exception) { // VchLt\Path\Exception\PathException
        error_log($exception->getMessage());
    }
    header('Location: /course'); // the current URL without path-code
    exit;
}
```

A bare `submitProgress()` input is sent as the milestone value. Use `ProgressSubmission` to supply
completeness separately, to attach a `MilestoneFlag`, or for a data-less completion milestone.

A milestone's value is a Path data field of its `type`. `Milestone::$valueType` is its JSON shape as
Path reports it (`string`, `number`, `boolean`, `string[]`, `object`, or `object[]`; null for a
data-less `completion`), and `Milestone::$options` lists a `select` or `multiselect` milestone's
choices.

An `object` or `object_array` milestone lists its fields in `Milestone::$fields` as `MilestoneField`
objects. Each is a scalar Path data field with a `key`, `label`, `fieldType`, `valueType`, and
`optional`, plus `options` for select fields. An `object` value is an associative array keyed by
field key, and an `object_array` value a list of them:

```php
$path->submitProgress('intake-form', ['role' => 'nurse', 'years' => 4, 'units' => ['ICU']]);
```

Unknown keys are rejected by Path, and so is a value that leaves out a field not marked `optional`.
`fields` is null for every other milestone type.

## Milestone flags

A `MilestoneFlag` flags a submission for course staff. It takes a level (`MilestoneFlag::LEVEL_INFO`,
`LEVEL_WARNING`, or `LEVEL_CRITICAL`) and a message of 1–500 characters. Pass it as the `flag`
argument of `ProgressSubmission::withData()` or `ProgressSubmission::completion()`. The
[root README](../README.md#milestone-flags) explains how Path stores and shows flags.

```php
$path->submitProgress('attended-orientation', ProgressSubmission::completion(
    true,
    new MilestoneFlag(MilestoneFlag::LEVEL_INFO, 'Attended the make-up session'),
));

$flag = $path->getProgress($state, 'quiz-1')?->flag; // ?MilestoneFlag
```

`Progress::$flag` is the latest submission's flag or `null`, both in learner state and in the
`Progress` that `submitProgress()` returns. Every submission replaces it, so a bare input, or a
`ProgressSubmission` without a flag, clears it, including a flag staff set in Path. To change the
value and keep the flag, send the current one back:

```php
$current = $path->getProgress($state, 'quiz-1');
$path->submitProgress('quiz-1', ProgressSubmission::withData(55, complete: false, flag: $current?->flag));
```

The SDK does not validate the level or message before sending; Path rejects an invalid flag with an
`ApiException`. `getLearnerState()` treats a malformed flag in a response like any other shape
failure.

`getLearnerState()` intentionally catches request, authorization, server, decoding, and shape
failures and returns the stable logged-out state. Other methods throw:

- `TransportException` for PSR client/network failures
- `ApiException` for non-success HTTP status codes
- `ResponseException` for encoding, decoding, or response-shape failures

When a response includes `set-auth-token`, the supplied `TokenStorageInterface` receives it before
the HTTP status is evaluated. A successful `logout()` clears that token storage.

Learner-store values are arrays containing scalar, object, `object_array`, and map shapes. The
store is never loaded by `getLearnerState()`.
