import { useEffect, useRef, useState } from "react";

export default function MeetingAiNotesRehearsal({ api, proposalId }) {
  const [step, setStep] = useState("idle");
  const [receipt, setReceipt] = useState("");
  const pending = useRef(null);
  useEffect(() => () => pending.current?.abort(), []);
  async function confirm() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setStep("sending");
    try {
      const result = await api.run("notes-export", { proposalId }, controller.signal);
      if (controller.signal.aborted) return;
      if (result?.mode !== "fictional" || result.fixtureReceipt !== true || result.saved !== false ||
          !/^fixture-note-[1-9][0-9]*$/.test(result.noteId ?? "")) throw new Error("Unexpected rehearsal receipt");
      setReceipt(result.noteId);
      setStep("done");
    } catch {
      if (!controller.signal.aborted) setStep("failed");
    } finally {
      if (pending.current === controller) pending.current = null;
    }
  }
  return <div role="group" aria-label="Fictional Notes export">
    {step === "idle" && <button type="button" onClick={() => setStep("confirm")}>Rehearse Save to Notes</button>}
    {(step === "confirm" || step === "sending" || step === "failed") && <>
      <p>This is a fictional copy of the approved follow-up. It won’t create a real note or connect your Notes account.</p>
      {step === "failed" && <p role="alert">No receipt was confirmed. Check consent and try again.</p>}
      <button type="button" disabled={step === "sending"} onClick={confirm}>Confirm fictional copy</button>{" "}
      <button type="button" disabled={step === "sending"} onClick={() => setStep("idle")}>Cancel fictional copy</button>
      {step === "sending" && <p role="status">Checking the fictional copy…</p>}
    </>}
    {step === "done" && <p role="status">Fictional receipt {receipt}. No real note was saved.</p>}
  </div>;
}
