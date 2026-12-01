// One check in a throwaway git worktree of HEAD: the unmodified tree, or a piece removed from it.
import { spawn, spawnSync } from "node:child_process";
import {
	appendFileSync,
	mkdirSync,
	mkdtempDisposableSync,
	openSync,
	readFileSync,
	rmSync,
} from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { basename, join } from "node:path";
import { filesNamedIn, type Piece, pieceRemove, pnpmRun } from "./pieces.ts";
import { gitRun } from "./process-run.ts";

// A checkout of HEAD that goes away with the scope; `path` is the app inside it. The folder's
// unique name is also the worktree's name in git, so checks running at once never share one.
const worktreeCreate = (directory: string) => {
	const folder = mkdtempDisposableSync(join(tmpdir(), "piece-check-"));
	const root = join(folder.path, basename(folder.path));
	try {
		gitRun(directory, ["worktree", "add", "--detach", "--quiet", root, "HEAD"]);
	} catch (error) {
		rmSync(folder.path, { force: true, recursive: true });
		throw error;
	}
	return {
		path: join(root, gitRun(directory, ["rev-parse", "--show-prefix"]).trim()),
		[Symbol.dispose]() {
			try {
				gitRun(directory, ["worktree", "remove", "--force", root]);
			} finally {
				rmSync(folder.path, { force: true, recursive: true });
				gitRun(directory, ["worktree", "prune"]);
			}
		},
	};
};

// `unchecked` marks a failure that says nothing about the tree or the piece: the install of
// dependencies failed (registry error, store race, network), so no check ran.
export type PieceCheckFailure = {
	files: string[];
	output: string;
	step: string;
	unchecked?: boolean;
};

export const pieceCheckFailureInstall = (
	output: string,
): PieceCheckFailure => ({
	files: [],
	output,
	step: "pnpm install",
	unchecked: true,
});

// `pnpm check` and `pnpm test` on HEAD with nothing removed. A tree that fails them fails every
// piece's check for the same reason, so no piece is to blame until this passes.
export const treeCheck = (directory: string): PieceCheckFailure | undefined => {
	using worktree = worktreeCreate(directory);
	const tree = worktree.path;
	const installed = pnpmRun(tree, ["install", "--frozen-lockfile"]);
	if (!installed.ok) {
		return pieceCheckFailureInstall(installed.output);
	}
	for (const step of ["check", "test"]) {
		const ran = pnpmRun(tree, [step]);
		if (!ran.ok) return { files: [], output: ran.output, step: `pnpm ${step}` };
	}
	return undefined;
};

// The tools a piece's check runs in its worktree; a test replaces them.
type PieceCheckTools = {
	pieceRemove: typeof pieceRemove;
	pnpmRun: typeof pnpmRun;
};

// Installs, removes the pieces and tests in a worktree at `tree`. Only a failure after a
// successful install blames the piece.
export const pieceCheckRun = ({
	first,
	piece,
	tools,
	tree,
}: {
	first: Piece[];
	piece: Piece;
	tools: PieceCheckTools;
	tree: string;
}): PieceCheckFailure | undefined => {
	const installed = tools.pnpmRun(tree, ["install", "--frozen-lockfile"]);
	if (!installed.ok) return pieceCheckFailureInstall(installed.output);
	for (const name of [...first, piece]) {
		const failed = tools.pieceRemove(tree, name);
		if (failed !== undefined) {
			return {
				...failed,
				step: `pnpm piece-remove ${name}`,
				...(failed.packageManager === undefined
					? {}
					: { step: failed.packageManager, unchecked: true }),
			};
		}
	}
	const tested = tools.pnpmRun(tree, ["test"]);
	return tested.ok
		? undefined
		: {
				files: filesNamedIn(tested.output),
				output: tested.output,
				step: "pnpm test",
			};
};

export const pieceCheck = (
	directory: string,
	{ first, piece }: { first: Piece[]; piece: Piece },
): PieceCheckFailure | undefined => {
	const diag = diagCreate(piece);
	if (diag === undefined) {
		using worktree = worktreeCreate(directory);
		return pieceCheckRun({
			first,
			piece,
			tools: { pieceRemove, pnpmRun },
			tree: worktree.path,
		});
	}
	try {
		using worktree = diag.timed("worktree add", () =>
			worktreeCreate(directory),
		);
		return pieceCheckRun({
			first,
			piece,
			tools: {
				pieceRemove: (tree, name) =>
					diag.timed(`piece-remove ${name}`, () => pieceRemove(tree, name)),
				pnpmRun: (tree, args) => {
					if (args[0] !== "test") {
						return diag.timed(`pnpm ${args.join(" ")}`, () =>
							pnpmRun(tree, args),
						);
					}
					diag.snapshot("before test run1");
					const ran = diag.timed("pnpm test run1", () =>
						pnpmRun(tree, diag.testArgs("run1")),
					);
					diag.write(
						`run1 ok=${ran.ok}:\n${ran.output.split("\n").slice(-30).join("\n")}`,
					);
					diag.testsSummary("run1");
					diag.snapshot("after test run1");
					const again = diag.timed("pnpm test run2", () =>
						pnpmRun(tree, diag.testArgs("run2")),
					);
					diag.write(
						`run2 ok=${again.ok}:\n${again.output.split("\n").slice(-30).join("\n")}`,
					);
					diag.testsSummary("run2");
					return ran;
				},
			},
			tree: worktree.path,
		});
	} finally {
		diag.stop();
	}
};

// TEMPORARY DIAGNOSTICS (#815): with PIECE_CHECK_DIAG set to a folder, a piece's check writes step
// timings, a once-a-second sample of the runner (vmstat, PSI, dirty pages, top processes) and each
// test's duration to that folder. Not for merging.
const diagFolder = process.env["PIECE_CHECK_DIAG"];

const diagShell = (command: string): string =>
	spawnSync("bash", ["-c", command], { encoding: "utf8" }).stdout ?? "";

const diagSampler = `
while true; do
	echo "@ $(date +%s.%N | cut -c1-14) load=$(cut -d' ' -f1-4 /proc/loadavg)"
	for f in cpu io memory; do echo "  psi.$f $(tr '\\n' ' ' < /proc/pressure/$f)"; done
	echo "  mem $(grep -E '^(MemAvailable|Cached|Dirty|Writeback|AnonPages|SwapFree|Shmem):' /proc/meminfo | tr -s ' ' | tr '\\n' ' ')"
	sleep 1
done`;

const diagTop = `top -b -c -d 2 -w 220 | awk '/^top -/{n=0} {n++; if (n<=16) {print; fflush()}}'`;

export const diagTestsSummary = (file: string): string => {
	type Report = {
		testResults: {
			assertionResults: {
				duration?: number;
				fullName: string;
				status: string;
			}[];
			endTime: number;
			name: string;
			startTime: number;
		}[];
	};
	let report: Report;
	try {
		report = JSON.parse(readFileSync(file, "utf8")) as Report;
	} catch (error) {
		return `no report at ${file}: ${String(error)}`;
	}
	const origin = Math.min(...report.testResults.map((r) => r.startTime));
	const files = report.testResults
		.map((r) => ({
			duration: r.endTime - r.startTime,
			name: r.name.replace(/^.*?\/app\//, ""),
			start: r.startTime - origin,
		}))
		.sort((a, b) => a.start - b.start);
	const tests = report.testResults
		.flatMap((r) =>
			r.assertionResults.map((t) => ({
				duration: t.duration ?? 0,
				file: r.name.replace(/^.*?\/app\//, ""),
				name: t.fullName,
				status: t.status,
			})),
		)
		.sort((a, b) => b.duration - a.duration);
	const spawning = tests.filter((t) =>
		/scripts\/pieces\.test|scripts\/template-upgrade\.test|src\/seed\.test/.test(
			t.file,
		),
	);
	const total = tests.reduce((sum, t) => sum + t.duration, 0);
	return [
		`tests=${tests.length} sum=${Math.round(total)}ms files=${files.length} origin=${origin}`,
		"-- slowest 40 tests --",
		...tests
			.slice(0, 40)
			.map(
				(t) => `${Math.round(t.duration)}ms ${t.status} ${t.file} > ${t.name}`,
			),
		"-- spawning files' tests --",
		...spawning.map(
			(t) => `${Math.round(t.duration)}ms ${t.status} ${t.file} > ${t.name}`,
		),
		"-- files by start (offset ms, duration ms) --",
		...files.map((f) => `+${f.start} ${f.duration}ms ${f.name}`),
	].join("\n");
};

const diagCreate = (piece: string) => {
	if (diagFolder === undefined || diagFolder === "") return undefined;
	mkdirSync(diagFolder, { recursive: true });
	const log = join(diagFolder, `${piece}.txt`);
	const started = performance.now();
	const write = (text: string) => {
		appendFileSync(
			log,
			`[${((performance.now() - started) / 1000).toFixed(1)}s ${(Date.now() / 1000).toFixed(1)}] ${text}\n`,
		);
	};
	const samples = openSync(join(diagFolder, `${piece}.samples.txt`), "a");
	const vmstat = openSync(join(diagFolder, `${piece}.vmstat.txt`), "a");
	const top = openSync(join(diagFolder, `${piece}.top.txt`), "a");
	const children = [
		spawn("bash", ["-c", diagSampler], {
			detached: true,
			stdio: ["ignore", samples, samples],
		}),
		spawn("vmstat", ["-t", "-w", "1"], {
			detached: true,
			stdio: ["ignore", vmstat, vmstat],
		}),
		spawn("bash", ["-c", diagTop], {
			detached: true,
			stdio: ["ignore", top, top],
		}),
	];
	for (const child of children) child.unref();
	write(
		`nproc=${diagShell("nproc").trim()} availableParallelism=${availableParallelism()} kernel=${diagShell("uname -r").trim()}`,
	);
	write(
		`vm: ${diagShell("sysctl vm.dirty_ratio vm.dirty_background_ratio vm.dirty_bytes vm.dirty_background_bytes vm.swappiness 2>&1 | tr '\\n' ' '")}`,
	);
	write(
		`df tmp:\n${diagShell(`df -h ${tmpdir()} . 2>&1; mount | grep -E ' / | /tmp ' 2>&1`)}`,
	);
	const timed = <T>(label: string, run: () => T): T => {
		const at = performance.now();
		write(`start ${label}`);
		const result = run();
		write(`end ${label}: ${((performance.now() - at) / 1000).toFixed(1)}s`);
		return result;
	};
	const snapshot = (label: string) => {
		write(
			`snapshot ${label}:\n${diagShell(
				[
					"grep -E '^(MemTotal|MemFree|MemAvailable|Cached|Dirty|Writeback|AnonPages|SwapTotal|SwapFree):' /proc/meminfo",
					"for f in cpu io memory; do echo \"psi.$f: $(tr '\\n' ' ' < /proc/pressure/$f)\"; done",
					"echo procs:; ps -eo pid,ppid,stat,etimes,time,pcpu,rss,args --sort=-pcpu | cut -c1-220 | head -40",
					't=$(date +%s%N); for i in $(seq 20); do git --version > /dev/null; done; echo "20x git --version: $(( ($(date +%s%N) - t) / 1000000 ))ms"',
					't=$(date +%s%N); for i in $(seq 5); do node -e 0; done; echo "5x node -e 0: $(( ($(date +%s%N) - t) / 1000000 ))ms"',
					't=$(date +%s%N); d=$(mktemp -d); for i in $(seq 5); do git init -q "$d/$i"; done; rm -rf "$d"; echo "5x git init: $(( ($(date +%s%N) - t) / 1000000 ))ms"',
				].join("\n"),
			)}`,
		);
	};
	return {
		snapshot,
		stop: () => {
			for (const child of children) {
				try {
					if (child.pid !== undefined) process.kill(-child.pid);
				} catch {}
			}
		},
		testArgs: (run: string) => [
			"test",
			"--reporter=default",
			"--reporter=json",
			`--outputFile.json=${join(diagFolder, `${piece}.${run}.json`)}`,
		],
		testsSummary: (run: string) =>
			write(
				`tests ${run}:\n${diagTestsSummary(join(diagFolder, `${piece}.${run}.json`))}`,
			),
		timed,
		write,
	};
};
