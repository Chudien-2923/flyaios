// Module thay thế `@oh-my-pi/pi-coding-agent` khi hook OMP chạy trong agy-bridge.
// Hook chỉ `import type` package này, trừ `staff-runtime/learn.ts` lấy `discoverSlashCommands` lúc chạy.
// Giữ đúng ngữ nghĩa OMP: chỉ đếm command file (`.omp/commands`, `~/.omp/agent/commands`), không đếm Skill.
import { existsSync, readdirSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";

export async function discoverSlashCommands(cwd: string): Promise<{ name: string }[]> {
	const home = process.env.AGY_BRIDGE_HOME ?? homedir();
	const names = new Set<string>();
	for (const dir of [join(cwd, ".omp", "commands"), join(home, ".omp", "agent", "commands")]) {
		if (!existsSync(dir)) continue;
		for (const file of readdirSync(dir)) if (file.endsWith(".md")) names.add(file.slice(0, -3));
	}
	return [...names].map(name => ({ name }));
}
