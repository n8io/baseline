---
"@n8io/baseline-logger": minor
"@n8io/baseline-error-tracking": minor
"@n8io/baseline-queue": patch
"app": major
---

An Error report says what failed instead of only "Error" (#1413). Its title is the class name and the message the error was logged with, which is fixed text, then the error's `code`; each cause shows its own code. The error's own message still never leaves the process. A Project gets the log message by handing it on, as `app@32.0.0:apps/app/src/error-tracking-open.ts` does in `loggerErrorListen`.

`log-message-literal` is stricter: a log's message must be a string written in the call, or a choice between such strings. `error.message`, a template literal, a function's result or, beside fields, a variable is refused; put the value in the fields.

The queue's warnings from pg-boss are now logged as "Queue warning; the queue keeps working", with pg-boss's own text in `queueWarning.message`. An alert that matched that text must match the field.
