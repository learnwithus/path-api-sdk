# Craft CMS

The Composer package includes a Craft 4/5 module. Add it to the consuming project's `config/app.php`:

```php
use VchLt\Path\Craft\PathModule;

return [
    'modules' => [
        'path' => [
            'class' => PathModule::class,
            'pathUrl' => '$PATH_URL',
            'courseId' => '$PATH_COURSE_ID',
            'courseUrl' => '$PATH_COURSE_URL',
            'logoutRedirect' => '/',
        ],
    ],
    'bootstrap' => ['path'],
];
```

Set one `PATH_URL`, `PATH_COURSE_ID`, and `PATH_COURSE_URL` for each Craft environment. A complete
configuration and Twig page are in [`examples/craft`](../examples/craft).

The module intercepts the `?path-code=` login callback before Twig rendering, exchanges the code for a
token, writes `path_bearer_token`, and redirects with HTTP 303 to the same URL after removing only
that parameter. If the exchange fails, it logs the error and redirects without writing the cookie.
The raw `?path-token=` callback of older Path servers is still accepted. All other query parameters remain intact. The cookie uses `Path=/`, `SameSite=Lax`, HTTPS-only
`Secure`, and `HttpOnly=false`, matching the npm clients.

## Twig

The read-only `craft.path` variable exposes:

```twig
{% set state = craft.path.getLearnerState() %}
{% set user = craft.path.checkAuth() %}
{% set user = craft.path.getUser() %}
{% set course = craft.path.getCourse() %}
{% set milestones = craft.path.getMilestones() %}
{% set progress = craft.path.getProgress('module-one') %}
{% set loginUrl = craft.path.getLoginUrl(craft.app.request.absoluteUrl) %}
{% set store = craft.path.getLearnerStore() %}
```

Learner state is memoized for the current request so guards, layouts, and templates share one Path
call. The learner store stays separate and lazy. Loading state does not load the store.

Route guards belong to the consuming site:

```twig
{% if not craft.path.checkAuth() %}
  {% redirect craft.path.getLoginUrl(craft.app.request.absoluteUrl) %}
{% endif %}
```

Because state failures look logged out, this guard also redirects during authorization errors or a
Path outage.

## Writes and logout

Controllers can obtain `PathModule::getInstance()->getPath()` and call `submitProgress()` or
`updateLearnerStore()`. Mutation helpers are intentionally absent from Twig. To flag a submission
for course staff, pass a `ProgressSubmission` with a `MilestoneFlag`, as described in
[Milestone flags](php.md#milestone-flags). A submission without a flag clears the milestone's flag.

Templates can read a flag from the progress record:

```twig
{% set record = craft.path.getProgress('quiz-1') %}
{% if record and record.flag %}
  <p class="flag flag--{{ record.flag.level }}">{{ record.flag.message }}</p>
{% endif %}
```

Post a CSRF-protected form to the provided logout action:

```twig
<form method="post">
  {{ csrfInput() }}
  {{ actionInput('path/path/logout') }}
  <button type="submit">Log out</button>
</form>
```

The action calls Path, clears the local token only after success, and redirects to
`logoutRedirect`. Craft's normal CSRF validation remains enabled.
