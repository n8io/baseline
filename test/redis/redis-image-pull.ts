import { execFileSync } from "node:child_process";
import { redisImage } from "./redis-container-run.ts";

// Pulls the pinned Redis image before the root tests start, so a container start never includes a pull.
export default function redisImagePull(): void {
	execFileSync("docker", ["pull", "--quiet", redisImage], { stdio: "pipe" });
}
