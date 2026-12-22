import { useCallback, useEffect, useState } from "react";

// The signed-in account's saved meetings, where this deployment has them (`client.list`); otherwise "off".
// `waitForSaved`: the person just left a call with kept lines, and saving lands a moment after hang-up.
export function useSavedMeetings(client, waitForSaved = false) {
  const [state, setState] = useState({ status: client?.list ? "loading" : "off", meetings: [] });
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!client?.list) return undefined;
    const control = new AbortController();
    let retries = waitForSaved ? 5 : 0;
    let timer;
    const load = () => client.list(control.signal).then(meetings => {
      if (control.signal.aborted) return;
      setState({ status: "ready", meetings });
      if (!meetings.length && retries-- > 0) timer = setTimeout(load, 1000);
    }).catch(() => { if (!control.signal.aborted) setState({ status: "failed", meetings: [] }); });
    load();
    return () => { control.abort(); clearTimeout(timer); };
  }, [client, waitForSaved, attempt]);
  const reload = useCallback(() => setAttempt(n => n + 1), []);
  return { ...state, reload };
}
