import { configDefaults, defineConfig } from "vitest/config";

// `yarn accuracy` needs private recordings, so it stays out of the normal run.
const accuracy = process.env.ACCURACY === "1";

export default defineConfig({
  test: accuracy
    ? { include: ["tests/accuracy/**/*.test.ts"], testTimeout: 120_000, disableConsoleIntercept: true }
    : { exclude: [...configDefaults.exclude, "tests/accuracy/**"] },
});
