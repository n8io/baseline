// Loaded into each Server and Worker a test boots. The test run holds the other end of the child's stdin, and the OS
// closes it however that run ends (a timed-out hook, Ctrl+C, a kill), so the child never outlives it on its ports.
process.stdin.on("close", () => process.kill(process.pid, "SIGKILL"));
process.stdin.resume();
// Watching must not keep a child running that has nothing left to do.
(process.stdin as typeof process.stdin & { unref: () => void }).unref();
