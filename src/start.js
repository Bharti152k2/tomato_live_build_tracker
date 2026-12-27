const { spawn } = require("child_process");

const processes = [
  { name: "API", file: "src/server.js" },
  { name: "Dispatch Worker", file: "src/workers/dispatchWorker.js" },
];

let shuttingDown = false;
const children = [];

for (const item of processes) {
  const child = spawn(process.execPath, [item.file], {
    stdio: "inherit",
    env: process.env,
  });

  children.push({ ...item, child });

  child.on("error", (error) => {
    console.error(`${item.name} failed to start:`, error);
    shutdown(1);
  });

  child.on("exit", (code, signal) => {
    console.log(`${item.name} exited. Code: ${code}, Signal: ${signal}`);

    if (!shuttingDown) {
      shutdown(code || 1);
    }
  });
}

function shutdown(exitCode = 0) {
  if (shuttingDown) return;
  shuttingDown = true;

  console.log("Shutting down Tomato Live processes...");

  for (const item of children) {
    if (item.child.exitCode === null && !item.child.killed) {
      item.child.kill("SIGTERM");
    }
  }

  Promise.all(
    children.map(
      ({ child }) =>
        new Promise((resolve) => {
          if (child.exitCode !== null || child.signalCode !== null) {
            resolve();
          } else {
            child.once("exit", resolve);
          }
        })
    )
  ).then(() => process.exit(exitCode));
}

process.on("SIGTERM", () => shutdown(0));
process.on("SIGINT", () => shutdown(0));
