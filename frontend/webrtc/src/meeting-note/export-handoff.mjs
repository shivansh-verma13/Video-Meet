const finishKinds = new Set(['saved', 'declined', 'expired']);

// Call only from the explicit Export click. This helper is transport, not save authorization.
// createRequest must use the current VideoMeet session; it takes a proposalId, never an ownerId.
export function startNotesExport({
  windowRef, notesOrigin, proposalId, createRequest, signal,
  now = Date.now, timeoutMs = 60000,
}) {
  if (signal?.aborted) return Promise.resolve({outcome:'declined'});
  const origin = new URL(notesOrigin);
  if (origin.protocol !== 'https:' || origin.origin !== notesOrigin) throw new Error('INVALID_NOTES_ORIGIN');
  if (typeof proposalId !== 'string' || !/^[a-zA-Z0-9_-]{8,100}$/.test(proposalId)) throw new Error('INVALID_PROPOSAL');
  if (!Number.isFinite(timeoutMs) || timeoutMs < 1 || timeoutMs > 120000) throw new Error('INVALID_TIMEOUT');
  // A unique browsing context prevents reusing an older consent popup.
  const popup = windowRef.open(new URL('/export/meeting', origin).href, '_blank', 'popup,width=540,height=690');
  if (!popup) return Promise.resolve({outcome:'popup-blocked'});
  const deadline = now() + timeoutMs;
  const requestAbort = new AbortController();
  return new Promise(resolve => {
    let finished = false, ready = false, sent = false, grant, timer, closeCheck;
    function end(outcome) {
      if (finished) return;
      finished = true;
      grant = undefined;
      clearTimeout(timer);
      clearInterval(closeCheck);
      windowRef.removeEventListener('message', receive);
      signal?.removeEventListener('abort', cancel);
      requestAbort.abort();
      resolve({outcome});
    }
    function cancel() { end('declined'); }
    function deliver() {
      if (!ready || !grant || sent || finished) return;
      if (now() >= Math.min(deadline, grant.expiresAt)) return end('expired');
      if (popup.closed) return end('declined');
      const proof = grant.proof;
      grant = undefined;
      sent = true;
      try { popup.postMessage({type:'notes-export:request', proof},origin.origin); }
      catch { end('failed'); }
    }
    function receive(event) {
      if (event.origin !== origin.origin || event.source !== popup || finished || !event.data) return;
      if (now() >= deadline) return end('expired');
      if (event.data.type === 'notes-export:ready') { ready = true; deliver(); }
      if (sent && event.data.type === 'notes-export:result' && finishKinds.has(event.data.outcome)) end(event.data.outcome);
    }
    windowRef.addEventListener('message', receive);
    signal?.addEventListener('abort', cancel, {once:true});
    timer = setTimeout(() => end('expired'), timeoutMs);
    closeCheck = setInterval(() => { if (popup.closed) end('declined'); }, 250);
    Promise.resolve().then(() => {
      if (!finished) return createRequest({proposalId, signal: requestAbort.signal});
    }).then(result => {
      if (finished) return;
      if (typeof result?.proof !== 'string' || !/^[a-zA-Z0-9_-]{32,256}$/.test(result.proof) ||
          result?.consentUrl !== new URL('/export/meeting', origin).href || !Number.isFinite(result?.expiresAt)) return end('failed');
      if (now() >= result.expiresAt) return end('expired');
      grant = {proof:result.proof,expiresAt:result.expiresAt};
      clearTimeout(timer);
      timer = setTimeout(() => end('expired'), Math.max(0, Math.min(deadline,result.expiresAt)-now()));
      deliver();
    }, () => end('failed'));
  });
}
