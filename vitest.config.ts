import { configDefaults, defineConfig } from "vitest/config";

// `yarn accuracy` needs private recordings, so it stays out of the normal run.
const accuracy = process.env.ACCURACY === "1";

// Node 25+ has its own localStorage, which hides the one jsdom gives the tests.
const execArgv = ["--no-experimental-webstorage"];

export default defineConfig({
  define: { __COMMIT_SHA__: '"test"', __APP_VERSION__: '"test"' },
  test: accuracy
    ? { include: ["tests/accuracy/**/*.test.ts"], testTimeout: 120_000, execArgv, disableConsoleIntercept: true }
    : {
        // Named folders, because worktrees under .claude/ hold other copies of the tests.
        include: ["{src,tests}/**/*.test.{ts,tsx}"],
        exclude: [...configDefaults.exclude, "tests/accuracy/**"],
        execArgv,
      },
});
