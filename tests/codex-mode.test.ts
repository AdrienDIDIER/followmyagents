import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { codexApprovalsReviewer, codexAutoReview } from "../src/main/codex-mode";

let dir: string;
beforeEach(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), "fma-codex-mode-"));
});
afterEach(() => {
  fs.rmSync(dir, { recursive: true, force: true });
});

// Lignes au format observé dans un vrai rollout Codex 0.173 (phase0, 2026-12-04).
const turnContext = (reviewer: string) =>
  JSON.stringify({ timestamp: "2026-12-04T14:20:41.266Z", ordinal: 7, type: "turn_context", payload: { turn_id: "t", approval_policy: "on-request", approvals_reviewer: reviewer } });
const other = (text: string) =>
  JSON.stringify({ timestamp: "2026-12-04T14:20:42.000Z", type: "response_item", payload: { type: "message", content: [{ type: "input_text", text }] } });
const write = (lines: string[]) => {
  const f = path.join(dir, "rollout.jsonl");
  fs.writeFileSync(f, lines.join("\n") + "\n");
  return f;
};

describe("mode d'approbation Codex (transcript)", () => {
  it("lit approvals_reviewer du dernier turn_context", () => {
    const f = write([other("a"), turnContext("user"), other("b"), turnContext("auto_review"), other("c")]);
    expect(codexApprovalsReviewer(f)).toBe("auto_review");
    expect(codexAutoReview(f)).toBe(true);
  });

  it("l'utilisateur repasse en mode normal en cours de conversation", () => {
    const f = write([turnContext("auto_review"), other("x"), turnContext("user"), other("y")]);
    expect(codexAutoReview(f)).toBe(false);
  });

  it("valeur historique guardian_subagent = auto-review", () => {
    expect(codexAutoReview(write([turnContext("guardian_subagent")]))).toBe(true);
  });

  it("turn_context loin de la fin (grosse sortie de commande)", () => {
    const big = other("z".repeat(3 * 1024 * 1024));
    expect(codexAutoReview(write([turnContext("auto_review"), big, other("fin")]))).toBe(true);
  });

  it("un texte qui mentionne turn_context ne trompe pas la lecture", () => {
    const f = write([turnContext("user"), other('{"type":"turn_context","payload":{"approvals_reviewer":"auto_review"}}')]);
    expect(codexAutoReview(f)).toBe(false);
  });

  it("fichier absent, vide ou illisible : pas d'auto-review", () => {
    expect(codexAutoReview(path.join(dir, "absent.jsonl"))).toBe(false);
    expect(codexAutoReview(undefined)).toBe(false);
    expect(codexAutoReview(write([]))).toBe(false);
    expect(codexAutoReview(write(["{pas du json", other("x")]))).toBe(false);
  });
});
