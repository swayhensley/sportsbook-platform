import { execSync } from "node:child_process";

const ports = [3000, 3001, 4000];

function killOnWindows() {
  for (const port of ports) {
    try {
      const output = execSync(`netstat -ano | findstr :${port}`, {
        encoding: "utf8",
        stdio: ["pipe", "pipe", "ignore"],
      });

      const pids = new Set();
      for (const line of output.split(/\r?\n/)) {
        if (!line.includes("LISTENING")) continue;
        const pid = line.trim().split(/\s+/).at(-1);
        if (pid && pid !== "0") pids.add(pid);
      }

      for (const pid of pids) {
        execSync(`taskkill //F //PID ${pid}`, { stdio: "ignore" });
      }
    } catch {
      // Port not in use.
    }
  }
}

function killOnUnix() {
  execSync(`fuser -k ${ports.map((port) => `${port}/tcp`).join(" ")} 2>/dev/null || true`, {
    shell: true,
    stdio: "ignore",
  });
}

if (process.platform === "win32") {
  killOnWindows();
} else {
  killOnUnix();
}
