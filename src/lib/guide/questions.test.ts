import { describe, expect, it } from "vitest";
import { parsePatch } from "../git/parse";
import type { Guide } from "./guide";
import { lineKeys, linesLabel, parseAnswer, questionPrompt, type Thread } from "./questions";
import type { DiffLine } from "../types";

const file = parsePatch(`diff --git a/src/a.ts b/src/a.ts
index 1111111..2222222 100644
--- a/src/a.ts
+++ b/src/a.ts
@@ -10,3 +10,3 @@ function f() {
 const a = 1;
-const b = 2;
+const b = 3;
 return a + b;
`)[0];

const lines: DiffLine[] = file.hunks[0].lines.slice(1, 3);

const guide: Guide = {
  version: 1,
  agent: "claude",
  title: "Change b",
  overview: "Makes b bigger.",
  groups: [
    { id: "g-a", title: "Setup", explanation: "Sets things up.", keys: ["k1"] },
    { id: "g-b", title: "Bump b", explanation: "Bumps `b`.", keys: ["k2"] },
  ],
  labels: { k1: "src/setup.ts (new file, empty)", k2: "src/a.ts @@ -10,3 +10,3 @@ function f() { (+1 -1)" },
  createdAt: 1,
  updatedAt: 1,
};

function thread(exchanges: Thread["exchanges"]): Thread {
  return { id: "t", guide: 1, groupId: "g-b", about: { kind: "lines", file, lines }, exchanges, startedAt: null, error: null };
}

describe("selected lines", () => {
  it("are labeled with new line numbers, or old ones when only removed", () => {
    expect(linesLabel([lines[1]])).toBe("Line 11");
    expect(linesLabel([file.hunks[0].lines[0], lines[1], file.hunks[0].lines[3]])).toBe("Lines 10–12");
    expect(linesLabel([lines[0]])).toBe("Old line 11");
    expect(linesLabel(file.hunks[0].lines)).toBe("Old line 11, lines 10–12");
  });

  it("are keyed on both sides", () => {
    expect([...lineKeys(file.hunks[0].lines.slice(0, 2))].sort()).toEqual(["new:10", "old:10", "old:11"]);
  });
});

describe("question prompts", () => {
  it("show the step, its diff, the selection and the question", () => {
    const p = questionPrompt(guide, guide.groups[1], thread([{ question: "Why 3?", answer: null }]));
    expect(p).toContain("# Step 2 of 2: Bump b");
    expect(p).toContain("Bumps `b`.");
    expect(p).toContain("@@ -10,3 +10,3 @@ function f() {\n const a = 1;\n-const b = 2;");
    expect(p).toContain("```diff\n11 -const b = 2;\n11 +const b = 3;\n```");
    expect(p).toContain("# Question\n\nWhy 3?");
    expect(p).not.toContain("# Conversation so far");
  });

  it("carry the earlier questions and answers of a thread", () => {
    const p = questionPrompt(
      guide,
      guide.groups[1],
      thread([
        { question: "Why 3?", answer: "Because of `c`." },
        { question: "What is c?", answer: null },
      ]),
    );
    expect(p).toContain("# Conversation so far\n\nQuestion: Why 3?\n\nAnswer: Because of `c`.");
    expect(p).toContain("# Question\n\nWhat is c?");
  });
});

describe("questions about a passage of the explanation", () => {
  const binary = { ...file, id: "img", path: "logo.png", status: "added" as const, hunks: [] };
  const passage = (exchanges: Thread["exchanges"]): Thread => ({
    ...thread(exchanges),
    about: { kind: "text", text: "Bumps b.\n\nSee c.", at: 0, files: [file, binary] },
  });

  it("show the step's changes to every file and quote the passage", () => {
    const p = questionPrompt(guide, guide.groups[1], passage([{ question: "Is this right?", answer: null }]));
    expect(p).toContain("a question about a passage of a step's explanation");
    expect(p).toContain("# This step's changes\n\n`src/a.ts`:\n\n```diff\n@@ -10,3 +10,3 @@");
    expect(p).toContain("`logo.png`: added, with no changed lines to show.");
    expect(p).toContain("# The selected passage\n\nFrom the step's explanation above:\n\n> Bumps b.\n>\n> See c.");
    expect(p).toContain("Answer the question about the selected passage.");
    expect(p).not.toContain("# The selected lines");
  });

  it("leave out files past the budget", () => {
    const big = { ...file, hunks: [{ ...file.hunks[0], lines: Array(300).fill(file.hunks[0].lines[0]) }] };
    const files = Array.from({ length: 7 }, (_, i) => ({ ...big, id: `f${i}`, path: `f${i}.ts` }));
    const p = questionPrompt(guide, guide.groups[1], { ...passage([{ question: "?", answer: null }]), about: { kind: "text", text: "x", at: 0, files } });
    expect(p).toContain("`f4.ts`:\n\n```diff");
    expect(p).toContain("Not shown, to keep this short: `f5.ts`, `f6.ts`.");
  });
});

describe("questions in the overview", () => {
  const lock = { ...file, id: "lock", path: "pnpm-lock.yaml" };
  const overview = (about: Thread["about"]): Thread => ({ ...thread([{ question: "Why?", answer: null }]), groupId: null, about });

  it("about the whole change show every step and the whole diff", () => {
    const p = questionPrompt(guide, null, overview({ kind: "diff", files: [file, lock] }));
    expect(p).toContain("have a question about the change as a whole.");
    expect(p).toContain("# The guide's steps\n\n## Step 1: Setup\n\nSets things up.\n\nIts changes:\n- src/setup.ts (new file, empty)");
    expect(p).toContain("## Step 2: Bump b\n\nBumps `b`.\n\nIts changes:\n- src/a.ts @@");
    expect(p).toContain("# The diff\n\n`src/a.ts`:\n\n```diff\n@@ -10,3 +10,3 @@");
    expect(p).toContain("`pnpm-lock.yaml`: modified, generated file: contents omitted.");
    expect(p).toContain("Answer the question about the change as a whole.");
    expect(p).not.toContain("# Step 2 of 2");
    expect(p).not.toContain("# The selected");
  });

  it("about a passage quote it from the overview", () => {
    const p = questionPrompt(guide, null, overview({ kind: "text", text: "Makes b bigger.", at: 0, files: [file] }));
    expect(p).toContain("a passage of the guide's overview");
    expect(p).toContain("# The selected passage\n\nFrom the guide's overview above:\n\n> Makes b bigger.");
    expect(p).toContain("# The diff\n\n`src/a.ts`:");
  });

  it("list at most a few changes per step", () => {
    const keys = Array.from({ length: 25 }, (_, i) => `x${i}`);
    const many: Guide = {
      ...guide,
      groups: [{ ...guide.groups[0], keys }],
      labels: Object.fromEntries(keys.map((k) => [k, `change ${k}`])),
    };
    const p = questionPrompt(many, null, overview({ kind: "diff", files: [file] }));
    expect(p).toContain("- change x19\n- … 5 more");
    expect(p).not.toContain("change x20");
  });
});

describe("answers", () => {
  it("are read from the agent's JSON", () => {
    expect(parseAnswer({ answer: "  Yes.\n" })).toBe("Yes.");
    expect(() => parseAnswer({ answer: " " })).toThrow();
    expect(() => parseAnswer("Yes")).toThrow();
  });
});
