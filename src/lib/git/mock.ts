// Browser-only stand-in for the Tauri backend, used by `pnpm dev` outside the
// app. Data comes from dev/mock.json (see scripts/record-mock.ts).
import type { DiffOutput, FileContent, SessionInfo, Side } from "../types";

interface Mock {
  session: SessionInfo;
  patch: string;
  wsPatch: string;
  branch?: string | null;
  files: Record<string, FileContent>;
}

let data: Promise<Mock> | null = null;
const load = () =>
  (data ??= fetch("/dev/mock.json").then((r) => {
    if (!r.ok) throw new Error("No dev/mock.json. Record one with: node scripts/record-mock.ts <repo> [git diff args]");
    return r.json();
  }));

export async function mockInvoke(cmd: string, args: Record<string, unknown>): Promise<unknown> {
  const m = await load();
  switch (cmd) {
    case "get_session":
      // `?guide` in the URL acts like `ss --guide`.
      return { ...m.session, startGuide: new URLSearchParams(location.search).has("guide") };
    case "get_diff":
      return { patch: m.patch, ignoreWhitespacePatch: args.ignoreWhitespace ? m.wsPatch : null, branch: m.branch ?? null } satisfies DiffOutput;
    case "read_file": {
      const key = [args.side as Side, args.path, args.blob ?? "", Boolean(args.base64)].join("\u0000");
      return m.files[key] ?? { kind: "missing" };
    }
    case "editor_target":
      return null;
    case "ai_agents":
      return [
        { kind: "claude", path: "/mock/claude" },
        { kind: "codex", path: null },
      ];
    case "ai_run":
      return args.job ? mockQuestionAnswer(String(args.prompt)) : mockGuideAnswer(String(args.prompt));
    case "guide_load":
      return null;
    case "guide_save":
    case "ai_cancel":
    case "settings_load":
    case "settings_save":
      return null;
  }
  throw new Error(`unknown command ${cmd}`);
}

/** A stand-in agent answer: groups the prompt's changes by top-level folder. */
async function mockGuideAnswer(prompt: string) {
  await new Promise((r) => setTimeout(r, 1500));
  const changes = [...prompt.matchAll(/^### ([cn]\d+) · (\S+)/gm)].map((m) => ({ id: m[1], dir: m[2].split("/")[0] }));
  const byDir = new Map<string, string[]>();
  for (const c of changes) byDir.set(c.dir, [...(byDir.get(c.dir) ?? []), c.id]);
  // Every other step shows a diagram or a chart, like an agent's would.
  const pictures = [
    "```mermaid\nflowchart LR\n  A[\"setItems()\"] --> B[\"sync()\"] --> C[\"syncGuide()\"]\n  C -- current --> D[\"stale = false\"]\n  C -- discard --> E[\"discard(); discarded = true\"]\n  C -- update --> F[\"#set(pruned)\"]\n  F -- job & agent --> G[\"#start(job)\"] -- error --> H[\"#failed = job\"] --> I[\"retry()\"]\n  F -- job, no agent --> J[\"stale = true\"]\n```",
    "```mermaid\nxychart-beta\n  title \"Lines changed per file\"\n  x-axis [Sidebar, tree.test, tree]\n  y-axis \"Lines\" 0 --> 40\n  bar [13, 6, 38]\n```",
  ];
  const groups = [...byDir].map(([dir, ids], i) => ({
    title: `Changes in ${dir}`,
    explanation: `Mock explanation for \`${dir}\`.\n\n- First point with **bold** text\n- Second point\n\n${pictures[i % pictures.length]}`,
    changes: ids,
  }));
  if (prompt.includes("# Current guide")) {
    return { title: "", overview: "", groups: [{ id: "g1", title: "", explanation: "", newChanges: changes.map((c) => c.id) }] };
  }
  const overview =
    "A mock guide made in the browser, without an agent. It groups the changes by top-level folder, so each step " +
    "shows how the UI handles a group with one or several files. The explanations use `inline code`, **bold** text " +
    "and lists, like an agent's would, and this overview is long enough to wrap over a few lines.";
  return { title: "Mock review guide", overview, groups };
}

/** A stand-in answer to a question about selected lines or a passage. */
async function mockQuestionAnswer(prompt: string) {
  await new Promise((r) => setTimeout(r, 1500));
  const question = /# Question\n\n([\s\S]*?)\n\n# How to answer/.exec(prompt)?.[1] ?? "";
  const lines = /# The selected lines[\s\S]*?```diff\n([\s\S]*?)\n```/.exec(prompt)?.[1].split("\n").length ?? 0;
  // From the first line: the diff below it can contain any text.
  const intro = prompt.slice(0, prompt.indexOf("\n"));
  const about = intro.includes("a passage")
    ? "the selected passage"
    : intro.includes("as a whole")
      ? "the whole change"
      : `${lines} selected ${lines === 1 ? "line" : "lines"}`;
  return {
    answer:
      `A mock answer about ${about}, made in the browser without an agent.\n\n` +
      `You asked: *${question}*\n\n- A point with \`inline code\`\n- Another with **bold** text`,
  };
}
