// Explicitly injected into the nonproduction Screening Room pilot.
// Same-origin VideoMeet cookies authenticate both writes; no Notes token is handled here.
export function createVideoMeetExportClient({ notesOrigin, windowRef, fetchImpl = (...args) => window.fetch(...args) }) {
  async function post(path, data, signal, expectedStatus) {
    const response = await fetchImpl("/auth/meeting-note-export/" + path, {
      method: "POST",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json", "X-VideoMeet-Request": "1" },
      body: JSON.stringify(data),
      signal,
    });
    if (response.status !== expectedStatus) throw new Error("VideoMeet export request failed");
    return response.json();
  }
  return {
    notesOrigin,
    windowRef,
    approveRecap: (snapshot, signal) => post("approve", snapshot, signal, 201),
    createRequest: ({ proposalId, signal }) => post("prepare", { proposalId }, signal, 200),
  };
}
