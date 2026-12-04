// Mode d'approbation d'une conversation Codex, lu dans son transcript (rollout JSONL).
//
// En mode « Approve for me » (Auto-review, approvals_reviewer = "auto_review"),
// Codex appelle QUAND MÊME le hook PermissionRequest, AVANT son relecteur automatique.
// Et le hook ne dit pas que ce mode est actif (permission_mode vaut "default").
// Constaté en conditions réelles (Codex 0.173, phase0, 2026-12-04).
// Si l'app gardait la demande, elle court-circuiterait l'auto-review. Le mode se lit
// donc dans le dernier "turn_context" du transcript, écrit au début de chaque tour.
import fs from "node:fs";

const FIRST_CHUNK = 256 * 1024;
const MAX_BYTES = 64 * 1024 * 1024;

/** Valeurs de approvals_reviewer qui confient les demandes au relecteur automatique de Codex. */
const AUTO_REVIEWERS = new Set(["auto_review", "guardian_subagent"]);

function lastTurnContextReviewer(text: string): string | undefined | null {
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i--) {
    const line = lines[i];
    if (!line.includes('"type":"turn_context"')) continue; // filtre rapide, vérifié après parse
    try {
      const e = JSON.parse(line);
      if (e?.type !== "turn_context") continue;
      const r = e.payload?.approvals_reviewer;
      return typeof r === "string" ? r : undefined;
    } catch {
      continue;
    }
  }
  return null; // pas de turn_context dans ce morceau
}

/** approvals_reviewer du dernier tour, ou undefined (fichier absent, illisible, champ absent). */
export function codexApprovalsReviewer(transcriptPath: string | undefined): string | undefined {
  if (!transcriptPath) return undefined;
  let fd: number;
  try {
    fd = fs.openSync(transcriptPath, "r");
  } catch {
    return undefined;
  }
  try {
    const size = fs.fstatSync(fd).size;
    // lecture depuis la fin, par morceaux de plus en plus grands
    for (let bytes = FIRST_CHUNK; ; bytes *= 4) {
      const n = Math.min(size, bytes, MAX_BYTES);
      const start = size - n;
      const buf = Buffer.alloc(n);
      fs.readSync(fd, buf, 0, n, start);
      let text = buf.toString("utf8");
      if (start > 0) text = text.slice(text.indexOf("\n") + 1); // première ligne coupée
      const r = lastTurnContextReviewer(text);
      if (r !== null) return r;
      if (start === 0 || n === MAX_BYTES) return undefined;
    }
  } catch {
    return undefined;
  } finally {
    fs.closeSync(fd);
  }
}

/** La conversation Codex est-elle en mode « Approve for me » (Auto-review) ? */
export function codexAutoReview(transcriptPath: string | undefined): boolean {
  const r = codexApprovalsReviewer(transcriptPath);
  return r !== undefined && AUTO_REVIEWERS.has(r);
}
