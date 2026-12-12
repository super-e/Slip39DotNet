// The factory's deterministic half. Agents decide; this script records,
// selects, and merges, so those steps behave the same on every run.
//
//   factory <command> [args]        (inside Claude Code, from the plugin's bin/)
//   node scripts/cli.ts <command>   (anywhere else; run it from your repository)
//
// Commands
//   preflight                       check the main checkout is ready to run the line
//   board                           show every ticket grouped by status
//   next [n]                        JSON list of up to n tickets ready to start
//   show <id>                       print a ticket, its spec, and its run record
//   set <id> <status> [note]        move a ticket to a new status
//   add --title <t> [--body <b>] [--body-stdin] [--source <s>] [--type <t>]
//   log <id> <stage> [json]         append an event to the ticket's run record
//   escalation-check <branch>       hard rules the approver must respect (JSON)
//   merge <id> <branch>             merge one approved branch (the merge queue)
//   commit-ledger [message]         commit changes under factory/
//   report                          yield, rework and escalation numbers
//
import { execFileSync, execSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseArgs } from "node:util";

// Run git from a fixed system directory instead of whatever comes first on PATH,
// so a writable folder early in PATH cannot substitute its own `git`.
// FACTORY_GIT overrides it for unusual installs.
const GIT =
  process.env.FACTORY_GIT ??
  ["/usr/bin/git", "/usr/local/bin/git", "/opt/homebrew/bin/git", "/bin/git"].find((p) => existsSync(p)) ??
  "/usr/bin/git";

const ROOT = execFileSync(GIT, ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const FACTORY = join(ROOT, "factory");
const TICKETS = join(FACTORY, "tickets");
const SPECS = join(FACTORY, "specs");
const RUNS = join(FACTORY, "runs");

const STATUSES = [
  "ready",
  "specced",
  "building",
  "reviewing",
  "approved",
  "needs-human",
  "merged",
  "rejected",
] as const;
type Status = (typeof STATUSES)[number];
const TERMINAL: ReadonlySet<Status> = new Set<Status>(["merged", "rejected"]);

interface Config {
  defaultBranch: string;
  maxParallel: number;
  maxRounds: number;
  commands: { setup: string; check: string; e2e: string; screenshot: string };
  alwaysEscalate: string[];
  maxDiffLines: number;
  // Generated files (EF Core migration designers, model snapshots, lock files)
  // that do not count toward maxDiffLines. Same pattern rules as alwaysEscalate.
  diffLinesExclude?: string[];
  migrations?: { path: string; destructive: string };
}

interface Ticket {
  id: string;
  title: string;
  status: Status;
  type: string;
  priority: number;
  depends_on: string[];
  source: string;
  body: string;
  file: string;
}

interface RunEvent {
  at: string;
  stage: string;
  [key: string]: unknown;
}

interface RunRecord {
  ticket: string;
  title: string;
  startedAt: string;
  finishedAt?: string;
  outcome?: string;
  events: RunEvent[];
}

const CONFIG_PATH = join(FACTORY, "config.json");
if (!existsSync(CONFIG_PATH)) {
  console.error(`factory: ${CONFIG_PATH} not found. Run /factory:init in this repository first.`);
  process.exit(1);
}
const config = JSON.parse(readFileSync(CONFIG_PATH, "utf8")) as Config;

// ---------- tickets ----------

function parseTicket(file: string): Ticket {
  const raw = readFileSync(file, "utf8").replaceAll("\r\n", "\n"); // Windows checkouts
  // Split the frontmatter with indexOf rather than a lazy regex: linear time on any input.
  const end = raw.startsWith("---\n") ? raw.indexOf("\n---", 3) : -1;
  if (end < 0) throw new Error(`${file} has no frontmatter`);
  const head = raw.slice(4, end);
  const rest = raw.slice(end + 4).replace(/^\n/, "");
  const fields: Record<string, string> = {};
  for (const line of head.split("\n")) {
    const colon = line.indexOf(":");
    const key = colon > 0 ? line.slice(0, colon) : "";
    if (/^\w+$/.test(key)) fields[key] = line.slice(colon + 1).trim();
  }
  const deps = (fields.depends_on ?? "[]").replace(/[[\]]/g, "").split(",").map((s) => s.trim()).filter(Boolean);
  // The id becomes a file name under factory/runs/, so it must not carry a path.
  if (!/^T-\d{1,6}$/.test(fields.id ?? "")) throw new Error(`${file} has an invalid id '${fields.id}'`);
  return {
    id: fields.id,
    title: fields.title,
    status: (fields.status ?? "ready") as Status,
    type: fields.type ?? "feature",
    priority: Number(fields.priority ?? 5),
    depends_on: deps,
    source: fields.source ?? "manual",
    body: rest.trim(),
    file,
  };
}

function writeTicket(t: Ticket): void {
  const front = [
    "---",
    `id: ${t.id}`,
    `title: ${t.title}`,
    `status: ${t.status}`,
    `type: ${t.type}`,
    `priority: ${t.priority}`,
    `depends_on: [${t.depends_on.join(", ")}]`,
    `source: ${t.source}`,
    "---",
    "",
  ].join("\n");
  writeFileSync(t.file, `${front}${t.body}\n`);
}

// Ticket ids compare by number, not as text: T-1000 comes after T-999, not
// between T-100 and T-101.
function byId(a: string, b: string): number {
  return a.localeCompare(b, "en", { numeric: true });
}

function allTickets(): Ticket[] {
  if (!existsSync(TICKETS)) return [];
  return readdirSync(TICKETS)
    .filter((f) => f.endsWith(".md"))
    .map((f) => parseTicket(join(TICKETS, f)))
    .sort((a, b) => byId(a.id, b.id));
}

function getTicket(id: string): Ticket {
  const t = allTickets().find((x) => x.id === id);
  if (!t) fail(`unknown ticket ${id}`);
  return t;
}

// ---------- run records ----------

function runPath(id: string): string {
  return join(RUNS, `${id}.json`);
}

function readRun(t: Ticket): RunRecord {
  const p = runPath(t.id);
  if (existsSync(p)) return JSON.parse(readFileSync(p, "utf8")) as RunRecord;
  return { ticket: t.id, title: t.title, startedAt: now(), events: [] };
}

function appendEvent(t: Ticket, stage: string, data: Record<string, unknown> = {}): void {
  const run = readRun(t);
  run.events.push({ at: now(), stage, ...data });
  if (TERMINAL.has(t.status) || stage === "needs-human") {
    run.outcome = t.status === "merged" || t.status === "rejected" ? t.status : "needs-human";
    run.finishedAt = now();
  }
  writeFileSync(runPath(t.id), `${JSON.stringify(run, null, 2)}\n`);
}

// ---------- git helpers ----------

function git(args: string[], opts: { allowFail?: boolean } = {}): { ok: boolean; out: string } {
  try {
    const out = execFileSync(GIT, args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    return { ok: true, out: out.trimEnd() };
  } catch (err) {
    if (!opts.allowFail) throw err;
    const e = err as { stdout?: string; stderr?: string };
    return { ok: false, out: `${e.stdout ?? ""}${e.stderr ?? ""}`.trim() };
  }
}

function dirtyOutsideFactory(): string[] {
  const lines = git(["status", "--porcelain"]).out.split("\n").filter(Boolean);
  return lines.map((l) => l.slice(3)).filter((p) => !p.startsWith("factory/"));
}

function commitLedger(message: string): boolean {
  git(["add", "factory"]);
  const staged = git(["diff", "--cached", "--quiet"], { allowFail: true });
  if (staged.ok) return false;
  git(["commit", "-m", message, "--no-verify"]);
  return true;
}

// ---------- commands ----------

function preflight(): void {
  const problems: string[] = [];
  const branch = git(["branch", "--show-current"]).out;
  if (branch !== config.defaultBranch) problems.push(`main checkout is on '${branch}', expected '${config.defaultBranch}'`);
  const dirty = dirtyOutsideFactory();
  if (dirty.length) problems.push(`uncommitted changes outside factory/: ${dirty.join(", ")}`);
  if (existsSync(join(ROOT, "package.json")) && !existsSync(join(ROOT, "node_modules")))
    problems.push(`dependencies missing, run: ${config.commands.setup}`);
  const ignore = existsSync(join(ROOT, ".gitignore")) ? readFileSync(join(ROOT, ".gitignore"), "utf8") : "";
  if (!ignore.includes(".claude/worktrees")) problems.push("add .claude/worktrees/ to .gitignore");
  if (problems.length) {
    console.log(JSON.stringify({ ok: false, problems }, null, 2));
    process.exit(1);
  }
  console.log(JSON.stringify({ ok: true, branch, maxParallel: config.maxParallel, maxRounds: config.maxRounds }));
}

function board(): void {
  const tickets = allTickets();
  for (const status of STATUSES) {
    const group = tickets.filter((t) => t.status === status);
    if (!group.length) continue;
    console.log(`\n${status.toUpperCase()} (${group.length})`);
    for (const t of group) console.log(`  ${t.id}  ${t.title}`);
  }
  console.log("");
}

function next(n: number): void {
  const tickets = allTickets();
  const merged = new Set(tickets.filter((t) => t.status === "merged").map((t) => t.id));
  const ready = tickets
    .filter((t) => t.status === "ready" && t.depends_on.every((d) => merged.has(d)))
    .sort((a, b) => a.priority - b.priority || byId(a.id, b.id))
    .slice(0, n)
    .map(({ id, title, type, priority, file }) => ({ id, title, type, priority, file: file.replace(`${ROOT}/`, "") }));
  console.log(JSON.stringify(ready, null, 2));
}

function show(id: string): void {
  const t = getTicket(id);
  console.log(readFileSync(t.file, "utf8"));
  const spec = join(SPECS, `${id}.md`);
  if (existsSync(spec)) console.log(`\n----- spec -----\n${readFileSync(spec, "utf8")}`);
  if (existsSync(runPath(id))) console.log(`\n----- run -----\n${readFileSync(runPath(id), "utf8")}`);
}

function setStatus(id: string, status: string, note?: string): void {
  if (!(STATUSES as readonly string[]).includes(status)) fail(`status must be one of ${STATUSES.join(", ")}`);
  const t = getTicket(id);
  const from = t.status;
  t.status = status as Status;
  writeTicket(t);
  appendEvent(t, status === "needs-human" ? "needs-human" : "status", { from, to: status, ...(note ? { note } : {}) });
  console.log(`${id}: ${from} -> ${status}`);
}

function add(argv: string[]): void {
  const { values } = parseArgs({
    args: argv,
    options: {
      title: { type: "string" },
      body: { type: "string" },
      "body-stdin": { type: "boolean", default: false },
      source: { type: "string", default: "manual" },
      type: { type: "string", default: "feature" },
      priority: { type: "string", default: "3" },
    },
  });
  if (!values.title) fail("add needs --title");
  const ids = allTickets().map((t) => Number(t.id.replace("T-", ""))).filter(Number.isFinite);
  const id = `T-${String((ids.length ? Math.max(...ids) : 0) + 1).padStart(3, "0")}`;
  // Long bodies come on stdin (fd 0), never from a path: the CLI takes its
  // arguments from agents, and a path argument would let one read any file.
  const body = values["body-stdin"] ? readFileSync(0, "utf8") : (values.body ?? "");
  const ticket: Ticket = {
    id,
    title: values.title.replaceAll("\n", " "),
    status: "ready",
    type: values.type!,
    priority: Number(values.priority),
    depends_on: [],
    source: values.source!,
    body: `## Request\n\n${body.trim() || values.title}`,
    file: join(TICKETS, `${id}.md`),
  };
  writeTicket(ticket);
  console.log(id);
}

function log(id: string, stage: string, json?: string): void {
  const data = json ? (JSON.parse(json) as Record<string, unknown>) : {};
  appendEvent(getTicket(id), stage, data);
  console.log(`${id}: logged ${stage}`);
}

// Patterns in alwaysEscalate are path prefixes ("src/Auth/") unless they
// contain a glob character, in which case they match the whole path:
// "*" stays inside one folder, "**/" spans folders, "?" is one character.
// Globs matter for .NET, where *.csproj and appsettings*.json sit in many folders.
function globToRegExp(glob: string): RegExp {
  if (glob.endsWith("/")) glob += "**"; // "**/Migrations/" means everything below it
  let re = "";
  for (let i = 0; i < glob.length; i++) {
    const c = glob[i];
    if (c === "*" && glob[i + 1] === "*") {
      i++;
      if (glob[i + 1] === "/") { i++; re += "(?:.*/)?"; } else re += ".*";
    } else if (c === "*") re += "[^/]*";
    else if (c === "?") re += "[^/]";
    else re += c.replace(/[.+^${}()|[\]\\]/g, String.raw`\$&`);
  }
  return new RegExp(`^${re}$`);
}

function matchesPattern(p: string, path: string): boolean {
  return /[*?]/.test(p) ? globToRegExp(p).test(path) : path === p || path.startsWith(p);
}

function protectedBy(path: string): string | undefined {
  return config.alwaysEscalate.find((p) => matchesPattern(p, path));
}

function excludedFromSize(path: string): boolean {
  return (config.diffLinesExclude ?? []).some((p) => matchesPattern(p, path));
}

function escalationCheck(branch: string): void {
  const base = config.defaultBranch;
  // -M finds renames; a rename row is "R<score>\told\tnew" and BOTH paths must
  // pass the rules, or moving a file out of (or into) a protected folder
  // would slip through.
  const files = git(["diff", "--name-status", "-M", `${base}...${branch}`]).out.split("\n").filter(Boolean);
  // --no-renames keeps one plain path per row, so exclusions match reliably.
  const numstat = git(["diff", "--numstat", "--no-renames", `${base}...${branch}`]).out.split("\n").filter(Boolean);
  let lines = 0;
  let excludedLines = 0;
  for (const row of numstat) {
    const [a, d, path] = row.split("\t");
    const n = (Number(a) || 0) + (Number(d) || 0);
    if (excludedFromSize(path)) excludedLines += n;
    else lines += n;
  }
  const reasons = files.flatMap((row) => rowRisks(row, branch));
  if (lines > config.maxDiffLines) reasons.push(`diff is ${lines} lines (limit ${config.maxDiffLines})`);
  const unique = [...new Set(reasons)];
  console.log(JSON.stringify({ branch, files: files.length, diffLines: lines, excludedLines, mustEscalate: unique.length > 0, reasons: unique }, null, 2));
}

function rowRisks(row: string, branch: string): string[] {
  const [kind, ...paths] = row.split("\t");
  const reasons: string[] = [];
  const kindRule: Record<string, string> = {
    D: `deletes ${paths[0]}`,
    R: `renames ${paths[0]} -> ${paths[1]}`,
    T: `changes file type of ${paths[0]}`,
  };
  if (kindRule[kind[0]]) reasons.push(kindRule[kind[0]]);
  for (const path of paths) reasons.push(...pathRisks(kind, path, branch));
  return reasons;
}

function pathRisks(kind: string, path: string, branch: string): string[] {
  const reasons: string[] = [];
  const hit = protectedBy(path);
  if (hit) reasons.push(`touches protected path ${path} (rule ${hit})`);
  if (config.migrations && path.startsWith(config.migrations.path)) reasons.push(...migrationRisks(kind, path, branch));
  return reasons;
}

// A new migration that only adds things can merge without a human. Editing a
// migration that already exists, or one that matches the config's
// `migrations.destructive` pattern, cannot.
function migrationRisks(kind: string, path: string, branch: string): string[] {
  if (!kind.startsWith("A")) return [`edits existing migration ${path}`];
  const sql = git(["show", `${branch}:${path}`]).out;
  const hit = new RegExp(config.migrations!.destructive, "i").exec(sql);
  const word = hit?.[1] ?? hit?.[0];
  return word ? [`migration ${path} contains ${word.toUpperCase()}`] : [];
}

function merge(id: string, branch: string): void {
  const t = getTicket(id);
  const current = git(["branch", "--show-current"]).out;
  if (current !== config.defaultBranch) fail(`merge must run on ${config.defaultBranch}, not ${current}`);
  commitLedger(`factory: ledger before merging ${id}`);
  const dirty = dirtyOutsideFactory();
  if (dirty.length) fail(`main checkout has uncommitted changes: ${dirty.join(", ")}`);

  const attempt = git(["merge", "--no-ff", "--no-commit", branch], { allowFail: true });
  if (!attempt.ok) {
    git(["merge", "--abort"], { allowFail: true });
    appendEvent(t, "merge", { result: "conflict", branch });
    commitLedger(`factory: ${id} merge conflict`);
    console.log(JSON.stringify({ id, result: "conflict", detail: attempt.out.split("\n").slice(-5) }));
    process.exit(3);
  }

  try {
    execSync(config.commands.check, { cwd: ROOT, stdio: "pipe" });
  } catch (err) {
    git(["merge", "--abort"], { allowFail: true });
    const out = String((err as { stdout?: Buffer }).stdout ?? "").split("\n").slice(-15).join("\n");
    appendEvent(t, "merge", { result: "checks-failed", branch });
    commitLedger(`factory: ${id} failed checks after merge`);
    console.log(JSON.stringify({ id, result: "checks-failed", detail: out }));
    process.exit(4);
  }

  git(["commit", "--no-verify", "-m", `factory: merge ${id} ${t.title}`]);
  t.status = "merged";
  writeTicket(t);
  appendEvent(t, "merge", { result: "merged", branch, commit: git(["rev-parse", "--short", "HEAD"]).out });
  commitLedger(`factory: ${id} merged`);
  console.log(JSON.stringify({ id, result: "merged", branch }));
}

function report(): void {
  if (!existsSync(RUNS)) return console.log("no runs yet");
  const runs = readdirSync(RUNS)
    .filter((f) => /^T-\d+\.json$/.test(f))
    .map((f) => JSON.parse(readFileSync(join(RUNS, f), "utf8")) as RunRecord)
    .sort((a, b) => byId(a.ticket, b.ticket));
  if (!runs.length) return console.log("no runs yet");

  const rows = runs.map((r) => {
    const rounds = r.events.filter((e) => e.stage === "build").length;
    const fails = r.events.filter((e) => e.stage === "evaluate" && e.verdict === "FAIL").length;
    const minutes = r.finishedAt ? (Date.parse(r.finishedAt) - Date.parse(r.startedAt)) / 60000 : undefined;
    const costFile = join(RUNS, `${r.ticket}.claude.json`);
    const cost = existsSync(costFile)
      ? Number((JSON.parse(readFileSync(costFile, "utf8")) as { total_cost_usd?: number }).total_cost_usd ?? 0)
      : undefined;
    return { ticket: r.ticket, outcome: r.outcome ?? "in progress", rounds, evaluatorFails: fails, minutes, cost };
  });

  console.table(
    rows.map((r) => ({
      ticket: r.ticket,
      outcome: r.outcome,
      rounds: r.rounds,
      "eval fails": r.evaluatorFails,
      minutes: r.minutes?.toFixed(1) ?? "",
      "cost (usd)": r.cost?.toFixed(2) ?? "",
    })),
  );

  const done = rows.filter((r) => r.outcome !== "in progress");
  const merged = done.filter((r) => r.outcome === "merged");
  const firstTime = merged.filter((r) => r.rounds <= 1);
  const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "n/a");
  console.log(`finished: ${done.length}`);
  console.log(`merged: ${merged.length} (${pct(merged.length, done.length)})`);
  console.log(`merged on the first build: ${firstTime.length} (${pct(firstTime.length, merged.length)})`);
  console.log(`sent to a human: ${done.filter((r) => r.outcome === "needs-human").length}`);
}

// ---------- utils ----------

function now(): string {
  return new Date().toISOString();
}

function fail(message: string): never {
  console.error(`factory: ${message}`);
  process.exit(1);
}

// ---------- dispatch ----------

const [command, ...rest] = process.argv.slice(2);
switch (command) {
  case "preflight":
    preflight();
    break;
  case "board":
    board();
    break;
  case "next":
    next(Number(rest[0] ?? config.maxParallel));
    break;
  case "show":
    show(rest[0]);
    break;
  case "set":
    setStatus(rest[0], rest[1], rest.slice(2).join(" ") || undefined);
    break;
  case "add":
    add(rest);
    break;
  case "log":
    log(rest[0], rest[1], rest[2]);
    break;
  case "escalation-check":
    escalationCheck(rest[0]);
    break;
  case "merge":
    merge(rest[0], rest[1]);
    break;
  case "commit-ledger":
    console.log(commitLedger(rest.join(" ") || "factory: update ledger") ? "committed" : "nothing to commit");
    break;
  case "report":
    report();
    break;
  default:
    console.log(readFileSync(new URL(import.meta.url), "utf8").split("\n").slice(0, 20).join("\n"));
    process.exit(command ? 1 : 0);
}
