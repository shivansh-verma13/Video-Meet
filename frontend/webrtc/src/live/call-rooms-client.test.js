import { createCallMessage, createCallRoom, parseCallId, readJoinAck, roomStatusCopy } from "./call-rooms-client";

const ID = "AbCdEfGhIjKlMnOpQrStUv";
const reply = (status, body) => jest.fn().mockResolvedValue({ ok: status >= 200 && status < 300, status, json: async () => body });

test("a call ID is taken from a bare ID or a pasted link, and nothing else", () => {
  expect(parseCallId(ID)).toBe(ID);
  expect(parseCallId(" http://127.0.0.1:5055/screening/live?call=" + ID + " ")).toBe(ID);
  expect(parseCallId("my-old-socket-id")).toBe("");
  expect(parseCallId("http://x/screening/live?call=short")).toBe("");
});

test("creating a call posts with the session cookie and maps failures to codes", async () => {
  const ok = reply(201, { callId: ID, expiresAt: 1_900_000_000_000 });
  await expect(createCallRoom(undefined, ok)).resolves.toEqual({ callId: ID, expiresAt: 1_900_000_000_000 });
  expect(ok).toHaveBeenCalledWith("/videomeet/calls", expect.objectContaining({ method: "POST", credentials: "same-origin" }));
  await expect(createCallRoom(undefined, reply(429, {}))).rejects.toMatchObject({ code: "rate_limited" });
  await expect(createCallRoom(undefined, reply(401, {}))).rejects.toMatchObject({ code: "sign_in_required" });
  await expect(createCallRoom(undefined, reply(503, {}))).rejects.toMatchObject({ code: "calls_unavailable" });
  await expect(createCallRoom(undefined, reply(201, { callId: "bad" }))).rejects.toMatchObject({ code: "failed" });
  await expect(createCallRoom(undefined, jest.fn().mockRejectedValue(new Error("offline")))).rejects.toMatchObject({ code: "failed" });
  expect(createCallMessage("rate_limited")).toMatch(/wait/i);
});

test("join acknowledgements and status copy follow the contract", () => {
  expect(readJoinAck({ ok: true, role: "host", expiresAt: 5, peer: null })).toMatchObject({ status: "waiting", role: "host", peerPresent: false });
  expect(readJoinAck({ ok: true, role: "guest", peer: { name: "Sam", present: true } })).toMatchObject({ status: "here", peerName: "Sam", peerPresent: true });
  expect(readJoinAck({ ok: false, reason: "busy" }).status).toBe("busy");
  expect(readJoinAck({ ok: false, reason: "anything" }).status).toBe("unavailable");
  expect(roomStatusCopy({ status: "here", role: "host", peerName: "Sam" })).toBe("Sam is here and wants to join.");
  expect(roomStatusCopy({ status: "here", role: "host", peerName: "Sam", afterCall: true })).toBe("Sam is still here. They can ask to join again.");
  expect(roomStatusCopy({ status: "here", role: "host", afterCall: true })).toBe("They’re still here. They can ask to join again.");
  expect(roomStatusCopy({ status: "here", role: "guest", peerName: "Sam", afterCall: true })).toBe("Sam is still here. Ask to join again when you’re ready.");
  expect(roomStatusCopy({ status: "here", role: "host", peerName: "" })).toBe("They’re here and want to join.");
});
