// Expandable justification for one trade: the written "why" (scripts/justify.ts or Claude's session),
// or, for Claude's entries, its thesis. Plain <details>, so it works without JS.
import { ExternalLink } from "lucide-react";
import type { Order } from "@/lib/engine";
import { usd } from "@/lib/format";

export function whyHeadline(o: Order) {
  return o.why?.headline ?? o.thesis?.summary ?? o.reason ?? "";
}

export default function WhyBox({ o, open = false, label = "Why" }: { o: Order; open?: boolean; label?: string }) {
  const w = o.why, t = o.thesis;
  if (!w && !t) return null;
  return (
    <details className="why" open={open}>
      <summary>{label}</summary>
      {w ? (
        <>
          {w.reasoning.map((p, i) => <p key={i}>{p}</p>)}
          {w.risks.length > 0 && (
            <>
              <h4>What would make this wrong</h4>
              <ul>{w.risks.map((r) => <li key={r}>{r}</li>)}</ul>
            </>
          )}
          {w.sources?.length ? (
            <p className="why-src">
              {w.sources.filter((s) => /^https?:\/\//i.test(s.url)).map((s) => (
                <a key={s.url} href={s.url} target="_blank" rel="noreferrer">{s.title} <ExternalLink size={11} /></a>
              ))}
            </p>
          ) : null}
        </>
      ) : (
        t && (
          <>
            <p>{t.summary}</p>
            <h4>Why now</h4>
            <p>{t.whyNow}</p>
            <h4>Catalysts</h4>
            <ul>{t.catalysts.map((c) => <li key={c}>{c}</li>)}</ul>
            <h4>What would make this wrong</h4>
            <ul>{t.risks.map((r) => <li key={r}>{r}</li>)}</ul>
            <p className="muted small">Target {usd(t.target)} · {t.horizon} · conviction {t.conviction}/5</p>
          </>
        )
      )}
    </details>
  );
}
