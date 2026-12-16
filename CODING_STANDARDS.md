# Coding standards

For reviewers. Each rule is a judgement call the linter can't make.

## Async starts are cancellable

Opening the microphone, loading a worklet and resuming audio all take time, and the first one waits on a permission prompt. The user can act before they finish.

Review every `await` between the user's tap and the running microphone, audio or timer. Each start needs a test that holds it pending, then does each of these:

| While it is pending | Expected once it settles |
| --- | --- |
| The user stops it | Everything it opened is closed |
| The component unmounts | Everything it opened is closed |
| The user starts it again | One copy is running, and the older start leaves the newer one alone |

`openMicrophone` in `src/microphone.ts` is the model: the caller gets a `close` at once, before the stream exists. `holdPrompt` in `src/microphone.test.tsx` shows how to hold a start pending.
