import { createLoopbackSpeechReview } from "./loopbackSpeechReview.mjs";

const fictionalLine = "The fictional launch moves to Thursday.";
const sameCall = (left, right) => left?.roomId === right?.roomId && left?.epoch === right?.epoch;

// Review harness entry only: never import this from the public route tree.
export function mountLoopbackSpeechPanel(container, options = {}) {
  const review = createLoopbackSpeechReview(options);
  if (!review) return null;
  const doc = container.ownerDocument;
  function append(tag, parent, value = "") {
    const element = doc.createElement(tag);
    element.textContent = value;
    parent.append(element);
    return element;
  }
  const panel = append("section", container);
  append("h2", panel, "Fictional transcript rehearsal");
  append("p", panel, "Uses one preset line. No microphone, recording, or Notes export.");
  const status = append("p", panel, "Check the signed-in test call to begin.");
  status.setAttribute("role", "status");
  const consent = append("button", panel, "Allow fictional transcript");
  const refresh = append("button", panel, "Check call status");
  const add = append("button", panel, "Add fictional line");
  const form = append("form", panel);
  const label = append("label", form, "Question about the transcript ");
  const input = append("input", label);
  input.name = "question";
  input.value = "When is the fictional launch?";
  input.maxLength = 250;
  input.required = true;
  const ask = append("button", form, "Ask");
  const results = append("div", panel);
  results.setAttribute("aria-live", "polite");
  const recap = append("section", panel);
  append("h3", recap, "Keep a fictional recap");
  append("p", recap, "Both participants must approve keeping a recap for up to 24 hours. This does not save to Notes.");
  const approveRetention = append("button", recap, "Approve 24-hour recap retention");
  const recapStatus = append("p", recap);
  recapStatus.setAttribute("role", "status");
  const retained = append("section", panel);
  append("h3", retained, "Retained recap evidence");
  const loadRecap = append("button", retained, "Open approved recap");
  const withdrawRecap = append("button", retained, "Remove recap for both participants");
  const retainedStatus = append("p", retained);
  retainedStatus.setAttribute("role","status");
  const evidence = append("div", retained);
  let latest = null, approved = false;
  let busy = false, closed = false, receipt = null, localScope = null, stream, answers;

  function clear() { results.replaceChildren(); }
  function sync() {
    const current = review.current();
    if (!sameCall(localScope, current) || !current?.consented) {
      receipt = null;
      approved = false;
      recapStatus.textContent = "";
      clear();
    }
    localScope = current;
    consent.textContent = current?.granted ? "Withdraw transcript consent" : "Allow fictional transcript";
    consent.disabled = busy || !current;
    refresh.disabled = loadRecap.disabled = busy;
    withdrawRecap.disabled = busy || !latest;
    approveRetention.disabled = busy || !current?.consented || approved;
    add.disabled = busy || !current?.consented || !!receipt;
    input.disabled = ask.disabled = busy || !current?.consented || !receipt;
  }
  function scopeStatus(scope) {
    if (!scope) return "No signed-in fictional call is available. Check the call again.";
    if (scope.consented) return "Both participants have allowed the fictional transcript.";
    return scope.granted ? "Waiting for the other participant to allow the transcript."
      : "Transcript is off. Both participants must opt in.";
  }
  async function run(action) {
    if (closed || busy) return;
    busy = true;
    sync();
    try { await action(); }
    catch { if (!closed) status.textContent = "The rehearsal request failed. Check call status."; }
    finally { busy = false; if (!closed) sync(); }
  }
  refresh.addEventListener("click", () => run(async () => {
    const scope = await review.refresh();
    if (!closed) status.textContent = scopeStatus(scope);
  }));
  consent.addEventListener("click", () => run(async () => {
    const state = review.current();
    if (!state) return;
    receipt = null;
    clear();
    stream?.cancel();
    answers?.cancel();
    const updated = await review.setConsent(!state.granted, state);
    if (closed) return;
    status.textContent = !state.granted || !updated ? scopeStatus(updated)
      : "Consent withdrawn. The fictional transcript was cleared.";
    if (!updated && state.granted) status.textContent =
      "Withdrawal wasn’t confirmed. Check call status and try again.";
  }));
  approveRetention.addEventListener("click", () => run(async () => {
    const state = review.current();
    if (!state?.consented || approved) return;
    const result = await review.approveRecapRetention(state);
    if (closed) return;
    approved = !!result;
    if (approved) recapStatus.textContent = "Your approval was recorded. This does not create a recap.";
    else status.textContent = "Recap approval wasn’t confirmed. Check call status.";
  }));
  loadRecap.addEventListener("click", () => run(async () => {
    latest = null;
    evidence.replaceChildren();
    const result = await review.readRetainedRecap();
    if (closed) return;
    latest = result;
    retainedStatus.textContent = result ? "Approved fictional transcript evidence." : "No retained recap is available.";
    for (const row of result?.evidence ?? []) {
      const figure = append("figure",evidence);
      append("blockquote",figure,row.text);
      append("figcaption",figure,"Transcript revision " + result.revision + " · Segment " + row.segmentId);
    }
  }));
  withdrawRecap.addEventListener("click", () => run(async () => {
    const prior = latest;
    if (!prior) return;
    latest = null;
    evidence.replaceChildren();
    const result = await review.withdrawRetainedRecap(prior);
    if (!closed) retainedStatus.textContent = result ? "Recap removed for both participants."
      : "Removal wasn’t confirmed. Reopen the recap to check.";
  }));
  add.addEventListener("click", () => run(async () => {
    const state = await review.refresh();
    if (!state?.consented || closed) { if (!closed) status.textContent = scopeStatus(state); return; }
    stream = review.openSpeech(value => { receipt = value; });
    const ok = await stream?.onSegment({ epoch:state.epoch, ordinal:0, text:fictionalLine });
    if (closed) return;
    if (!ok) { receipt = null; review.invalidate(); }
    status.textContent = ok ? "Fictional line added. Ask about it below." : "Line unavailable. Check call status.";
  }));
  form.addEventListener("submit", event => {
    event.preventDefault();
    void run(async () => {
      const before = review.current();
      const state = await review.refresh();
      clear();
      if (!receipt || !state?.consented || !sameCall(before,state) || closed) {
        if (!closed) status.textContent = scopeStatus(state);
        return;
      }
      answers = review.openAnswer();
      const answer = await answers?.ask({ question:input.value, revision:receipt.revision });
      if (closed) return;
      if (!answer) {
        review.invalidate();
        status.textContent = "Answer unavailable. Check call status.";
        return;
      }
      if (answer.status === "no_answer") append("p", results, "No supported answer in this transcript.");
      for (const excerpt of answer.excerpts) {
        const figure = append("figure", results);
        append("blockquote", figure, excerpt.text);
        append("figcaption", figure, "Transcript revision " + excerpt.citation.revision +
          " · Segment " + excerpt.citation.segmentId);
      }
    });
  });
  sync();
  return { close() {
    closed = true;
    stream?.cancel();
    answers?.cancel();
    review.close();
    panel.remove();
  } };
}
