import { configDefaults, defineConfig } from "vitest/config";

// `yarn accuracy` needs private recordings, so it stays out of the normal run.
const accuracy = process.env.ACCURACY === "1";

export default defineConfig({
  define: { __COMMIT_SHA__: '"test"', __APP_VERSION__: '"test"' },
  test: accuracy
    ? { include: ["tests/accuracy/**/*.test.ts"], testTimeout: 120_000, disableConsoleIntercept: true }
    : { exclude: [...configDefaults.exclude, "tests/accuracy/**"] },
});
