import { describe, expect, it } from "vitest";
import os from "node:os";
import path from "node:path";
import { lstat, mkdtemp, readlink, symlink } from "node:fs/promises";
import {
  cleanupStaleBrowserProfileLocks,
  formatTaskProcessError,
  isRetryableBrowserStartupError,
} from "../../src/gateway/executor.js";

describe("formatTaskProcessError", () => {
  it("includes the most useful recent process output", () => {
    const logs = Array.from({ length: 12 }, (_, index) => `line ${index + 1}`);

    expect(formatTaskProcessError(1, logs)).toBe(
      "Task process exited with code 1\nline 5\nline 6\nline 7\nline 8\nline 9\nline 10\nline 11\nline 12",
    );
  });

  it("retries only known browser startup failures", () => {
    expect(
      isRetryableBrowserStartupError([
        "ERROR: Unable to locate the ChatGPT model selector button.",
      ]),
    ).toBe(true);
    expect(isRetryableBrowserStartupError(["ERROR: connect ECONNREFUSED 127.0.0.1:40207"])).toBe(
      true,
    );
    expect(
      isRetryableBrowserStartupError([
        "ERROR: Gemini temporary page error: I'm sorry, it looks like something went wrong.",
      ]),
    ).toBe(true);
    expect(isRetryableBrowserStartupError(["ERROR: prompt submission failed"])).toBe(false);
  });

  it("removes Chromium singleton files only when the recorded process is gone", async () => {
    const profileDir = await mkdtemp(path.join(os.tmpdir(), "oracle-profile-"));
    await symlink(`${os.hostname()}-99999999`, path.join(profileDir, "SingletonLock"));
    await symlink("cookie", path.join(profileDir, "SingletonCookie"));
    await symlink("/tmp/missing-socket", path.join(profileDir, "SingletonSocket"));

    await expect(cleanupStaleBrowserProfileLocks(profileDir, () => false)).resolves.toBe(true);
    await expect(lstat(path.join(profileDir, "SingletonLock"))).rejects.toThrow();

    await symlink(`${os.hostname()}-${process.pid}`, path.join(profileDir, "SingletonLock"));
    await expect(cleanupStaleBrowserProfileLocks(profileDir, () => true)).resolves.toBe(false);
    await expect(readlink(path.join(profileDir, "SingletonLock"))).resolves.toContain(
      String(process.pid),
    );
  });
});
