# Coding standards

For reviewers. These are the rules the linter can't check.

## Direct imports

Import from the module that defines a thing. The linter catches `export *` files; also flag an `index.ts` of named re-exports.

## Async starts are cancellable

Opening the microphone, loading a worklet, resuming audio and keeping the screen awake all take time, and the first one waits on a permission prompt. The user can act before they finish.

Review every `await` between the user's tap and the running microphone, audio, timer or wake lock. Each start needs a test that holds it pending, then does each of these:

| While it is pending | Expected once it settles |
| --- | --- |
| The user stops it | Everything it opened is closed |
| The component unmounts | Everything it opened is closed |
| The user starts it again | One copy is running, and the older start leaves the newer one alone |

`openMicrophone` in `src/microphone.ts` is the model: the caller gets a `close` at once, before the stream exists. `holdPrompt` in `src/test/fake-microphone.ts` shows how to hold a start pending.
