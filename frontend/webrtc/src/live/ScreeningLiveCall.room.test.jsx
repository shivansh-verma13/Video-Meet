import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

jest.setTimeout(20000);

// The server contract is mocked at the socket: joinroom is acknowledged with whatever the test sets.
const mockSockets = [];
const mockPeers = [];
let mockJoinAck = { ok: true, role: "host", expiresAt: 0, peer: null };
jest.mock("socket.io-client", () => ({
  io: (url, options) => {
    const handlers = {};
    const socket = { url, options, id: "my-socket-id", connected: false, handlers,
      on: (name, handler) => { handlers[name] = handler; },
      removeAllListeners: jest.fn(),
      connect: () => { socket.connected = true; handlers.connect(); },
      disconnect: jest.fn(),
      emit: jest.fn((name, payload, ack) => { if (name === "joinroom") ack?.(mockJoinAck); }),
      timeout: () => socket,
    };
    mockSockets.push(socket);
    return socket;
  },
}));
jest.mock("simple-peer/simplepeer.min.js", () => function Peer(options) {
  const handlers = {};
  const peer = { options, handlers, on: (name, handler) => { handlers[name] = handler; }, signal: jest.fn(), destroy: jest.fn() };
  mockPeers.push(peer);
  return peer;
});

const ID = "AbCdEfGhIjKlMnOpQrStUv";
const signalingUrl = "http://127.0.0.1:5917";
const authClient = { initialSession: { authenticated: true, user: { id: "fixture-account", username: "fixture" } } };
const track = kind => ({ kind, enabled: true, stop: jest.fn() });
const media = () => { const t = [track("video"), track("audio")]; return { getTracks: () => t, getVideoTracks: () => t.filter(x => x.kind === "video"), getAudioTracks: () => t.filter(x => x.kind === "audio") }; };

beforeEach(() => {
  mockSockets.length = 0;
  mockPeers.length = 0;
  mockJoinAck = { ok: true, role: "host", expiresAt: Date.now() + 3_600_000, peer: null };
  Object.defineProperty(window, "crypto", { configurable: true, value: { randomUUID: () => "attempt-1" } });
  jest.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: jest.fn(async () => media()) }, configurable: true });
});
afterEach(() => { jest.restoreAllMocks(); delete window.crypto; });

function open(search, state, config) {
  render(<MemoryRouter initialEntries={[{ pathname: "/screening/live", search, state }]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl, createCall: jest.fn(), ...config }} /></MemoryRouter>);
}
const join = async () => { fireEvent.click(await screen.findByRole("button", { name: "Start camera and microphone" })); await waitFor(() => expect(mockSockets).toHaveLength(1)); };

test("a call link shows its link, Copy link and expiry in the lobby, and claims no presence before joining", async () => {
  const writeText = jest.fn().mockResolvedValue(undefined);
  Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  open("?call=" + ID, { role: "host", expiresAt: Date.now() + 3_600_000 });
  expect(await screen.findByText(/\/screening\/live\?call=AbCdEfGhIjKlMnOpQrStUv$/, {}, { timeout: 10000 })).toBeVisible();
  expect(screen.getByText(/Works until/)).toBeVisible();
  expect(screen.queryByText(/is here|Waiting for/)).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Copy link" }));
  expect(await screen.findByRole("button", { name: "Copied" })).toBeVisible();
  expect(writeText).toHaveBeenCalledWith(expect.stringMatching(/\/screening\/live\?call=AbCdEfGhIjKlMnOpQrStUv$/));
  expect(mockSockets).toHaveLength(0);
});

test("without ?call= the old socket-ID connect panel is unchanged and no room is joined", async () => {
  open("");
  await join();
  await screen.findByText("Ready to call.");
  expect(screen.getByLabelText("My call ID")).toHaveValue("my-socket-id");
  expect(mockSockets[0].emit).not.toHaveBeenCalledWith("joinroom", expect.anything(), expect.anything());
});

test("the host waits, sees the guest arrive only from the server, admits them, and sees them leave", async () => {
  open("?call=" + ID);
  await join();
  expect(mockSockets[0].emit).toHaveBeenCalledWith("joinroom", { callId: ID, resume: undefined }, expect.any(Function));
  expect((await screen.findAllByText("Waiting for the other person. Share the call link.")).length).toBeGreaterThan(0);
  expect(screen.queryByText(/is here/)).not.toBeInTheDocument();

  await act(async () => mockSockets[0].handlers.roompeer({ callId: ID, name: "Maya", present: true }));
  expect((await screen.findAllByText("Maya is here and wants to join.")).length).toBeGreaterThan(0);

  await act(async () => mockSockets[0].handlers.calluser({ callId: "offer-1", from: "guest-socket", signal: { offer: "x" }, name: "Maya", expiresAt: Date.now() + 600_000 }));
  expect(screen.getByRole("button", { name: "Admit" })).toBeEnabled();
  expect(screen.queryByRole("button", { name: "Answer call" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Decline" }));

  await act(async () => mockSockets[0].handlers.roompeer({ callId: ID, name: "Maya", present: false }));
  expect((await screen.findAllByText(/Maya left\. They can rejoin with the same link/)).length).toBeGreaterThan(0);
});

test("a guest dials the room once the host is present, with no client-chosen target", async () => {
  mockJoinAck = { ok: true, role: "guest", expiresAt: Date.now() + 3_600_000, peer: { name: "Host", present: true } };
  open("?call=" + ID);
  await join();
  await waitFor(() => expect(mockPeers).toHaveLength(1));
  expect(mockPeers[0].options.initiator).toBe(true);
  act(() => mockPeers[0].handlers.signal({ offer: "guest" }));
  const call = mockSockets[0].emit.mock.calls.find(([name]) => name === "calluser");
  expect(call[1]).toEqual(expect.objectContaining({ callId: "attempt-1", room: ID, signalData: { offer: "guest" } }));
  expect(call[1]).not.toHaveProperty("userToCall");
  expect(screen.getAllByText("Waiting for Host to let you in.").length).toBeGreaterThan(0);
});

test.each([
  [{ ok: false, reason: "unavailable" }, "This call link isn’t available. It may have expired or already have two people."],
  [{ ok: false, reason: "busy" }, "You’re already in this call in another tab."],
])("a refused join (%j) returns to the lobby with the plain reason", async (ack, message) => {
  mockJoinAck = ack;
  open("?call=" + ID);
  await join();
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  expect(screen.getByRole("button", { name: "Start camera and microphone" })).toBeEnabled();
});

test("the server closing the link ends the stage with a clear message", async () => {
  open("?call=" + ID);
  await join();
  await screen.findAllByText("Waiting for the other person. Share the call link.");
  await act(async () => mockSockets[0].handlers.roomclosed({ callId: ID, reason: "expired" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("This call link has expired.");
});

test("a malformed call link cannot be joined", async () => {
  open("?call=not-a-real-link");
  expect(await screen.findByRole("alert")).toHaveTextContent("This call link isn’t available");
  expect(screen.getByRole("button", { name: "Start camera and microphone" })).toBeDisabled();
});

test("the resume token from a join is kept per tab and sent on the next join; replaced is final", async () => {
  window.sessionStorage.clear();
  mockJoinAck = { ok: true, role: "host", expiresAt: Date.now() + 3_600_000, peer: null, resume: "token-1" };
  open("?call=" + ID);
  await join();
  await screen.findAllByText("Waiting for the other person. Share the call link.");
  expect(window.sessionStorage.getItem("videomeet:room-resume:" + ID)).toBe("token-1");
  await act(async () => mockSockets[0].handlers.roomclosed({ callId: ID, reason: "replaced" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("another tab");
  fireEvent.click(screen.getByRole("button", { name: "Start camera and microphone" }));
  await waitFor(() => expect(mockSockets).toHaveLength(2));
  expect(mockSockets[1].emit).toHaveBeenCalledWith("joinroom", { callId: ID, resume: "token-1" }, expect.any(Function));
});

test("leaving an answered link call sends a hang-up and keeps the socket open until callended arrives", async () => {
  mockJoinAck = { ok: true, role: "guest", expiresAt: Date.now() + 3_600_000, peer: { name: "Host", present: true } };
  open("?call=" + ID);
  await join();
  await waitFor(() => expect(mockPeers).toHaveLength(1));
  act(() => mockPeers[0].handlers.signal({ offer: "guest" }));
  await act(async () => mockSockets[0].handlers.callaccepted({ callId: "attempt-1", signal: { answer: "x" }, expiresAt: Date.now() + 600_000 }));
  await act(async () => mockPeers[0].handlers.connect());
  fireEvent.click(await screen.findByRole("button", { name: "Stop live setup" }));
  expect(mockSockets[0].emit).toHaveBeenCalledWith("endcall", { callId: "attempt-1", disposition: "hangup" });
  await act(async () => { await new Promise(r => setTimeout(r, 50)); });
  expect(mockSockets[0].disconnect).not.toHaveBeenCalled();
  await act(async () => mockSockets[0].handlers.callended({ callId: "attempt-1", reason: "ended" }));
  await waitFor(() => expect(mockSockets[0].disconnect).toHaveBeenCalled());
});

test("the host closing the link (roomclosed ended) tells the guest the link was closed", async () => {
  open("?call=" + ID);
  await join();
  await screen.findAllByText("Waiting for the other person. Share the call link.");
  await act(async () => mockSockets[0].handlers.roomclosed({ callId: ID, reason: "ended" }));
  expect(await screen.findByRole("alert")).toHaveTextContent("This call link was closed.");
});

test("where call links aren’t supported, ?call= is ignored and no room is joined", async () => {
  open("?call=" + ID, undefined, { createCall: undefined });
  await join();
  await screen.findByText("Ready to call.");
  expect(screen.getByLabelText("My call ID")).toHaveValue("my-socket-id");
  expect(mockSockets[0].emit).not.toHaveBeenCalledWith("joinroom", expect.anything(), expect.anything());
});

// The host admits an incoming call and its media transport connects.
async function admit(callId) {
  await act(async () => mockSockets[0].handlers.calluser({ callId, from: "guest-socket", signal: { offer: "x" }, name: "Maya", expiresAt: Date.now() + 600_000 }));
  fireEvent.click(screen.getByRole("button", { name: "Admit" }));
  const peer = mockPeers[mockPeers.length - 1];
  await act(async () => peer.handlers.signal({ answer: callId }));
  await act(async () => peer.handlers.connect());
}

// The real stylesheet hides the header during a call, so this link stands in for any route change (browser Back).
test("leaving the page during an answered call is a hang-up, and the socket waits for the server to confirm it", async () => {
  open("?call=" + ID);
  await join();
  await screen.findAllByText("Waiting for the other person. Share the call link.");
  await admit("offer-1");
  fireEvent.click(screen.getByRole("link", { name: "Back to Home" }));
  expect(mockSockets[0].emit).toHaveBeenCalledWith("endcall", { callId: "offer-1", disposition: "hangup" });
  expect(mockPeers[0].destroy).toHaveBeenCalled();
  expect(mockSockets[0].disconnect).not.toHaveBeenCalled();
  await act(async () => mockSockets[0].handlers.callended({ callId: "offer-1" }));
  await waitFor(() => expect(mockSockets[0].disconnect).toHaveBeenCalled());
});

test("the lobby captions choice is applied once, so a withdrawal is not undone by the next call", async () => {
  let optedIn = false;
  const scope = () => ({ roomId: "11111111-1111-4111-8111-111111111111", expiresAt: Date.now() + 600_000, consentVersion: 1, optedIn, bothOptedIn: false });
  const client = { read: jest.fn(async () => scope()), consent: jest.fn(async (_, next) => { optedIn = next; return scope(); }) };
  open("?call=" + ID, undefined, { publicCaptionRuntime: { client, createCapture: jest.fn() } });
  fireEvent.click(await screen.findByRole("switch", { name: /Live captions/ }));
  await join();
  await screen.findAllByText("Waiting for the other person. Share the call link.");
  await admit("offer-1");
  await waitFor(() => expect(client.consent).toHaveBeenCalledTimes(1));
  expect(client.consent.mock.calls[0][1]).toBe(true);
  fireEvent.click(await screen.findByRole("button", { name: "Turn off captions" }));
  await waitFor(() => expect(optedIn).toBe(false));
  await act(async () => mockSockets[0].handlers.callended({ callId: "offer-1" }));
  await admit("offer-2");
  expect(await screen.findByRole("button", { name: "Captions" })).toHaveAttribute("aria-pressed", "false");
  expect(client.consent).toHaveBeenCalledTimes(2);
});

test("after a hang-up the host is told the guest is still here, not asking, until they ask again or leave", async () => {
  open("?call=" + ID);
  await join();
  await screen.findAllByText("Waiting for the other person. Share the call link.");
  await act(async () => mockSockets[0].handlers.roompeer({ callId: ID, name: "Maya", present: true }));
  await admit("offer-1");
  await act(async () => mockSockets[0].handlers.callended({ callId: "offer-1" }));
  expect(screen.getByText("Maya is still here. They can ask to join again.")).toBeVisible();
  expect(screen.queryByText(/wants to join/)).not.toBeInTheDocument();
  expect(screen.getByText("Call ended.")).toBeVisible();

  // A real new request still offers Admit.
  await admit("offer-2");
  await act(async () => mockSockets[0].handlers.callended({ callId: "offer-2" }));
  expect(screen.getByText("Maya is still here. They can ask to join again.")).toBeVisible();

  // Once they leave the page, their next arrival is new.
  await act(async () => mockSockets[0].handlers.roompeer({ callId: ID, name: "Maya", present: false }));
  await act(async () => mockSockets[0].handlers.roompeer({ callId: ID, name: "Maya", present: true }));
  expect((await screen.findAllByText("Maya is here and wants to join.")).length).toBeGreaterThan(0);
});

test("the other person asking for captions is shown, and nothing turns on until this person allows it", async () => {
  let state = { roomId: "11111111-1111-4111-8111-111111111111", consentVersion: 0, optedIn: false, bothOptedIn: false, peerOptedIn: true };
  const client = {
    read: jest.fn(async () => state),
    consent: jest.fn(async (before, optedIn) => (state = { ...state, consentVersion: 1, optedIn, bothOptedIn: optedIn })),
  };
  open("?call=" + ID, undefined, { publicCaptionRuntime: { client, createCapture: jest.fn(() => ({ start: async () => true, cancel() {} })) } });
  await join();
  await screen.findAllByText("Waiting for the other person. Share the call link.");
  await admit("offer-1");
  expect(await screen.findByText("The other participant asked to turn on captions")).toBeVisible();
  expect(client.consent).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Allow captions" }));
  await waitFor(() => expect(screen.queryByText("The other participant asked to turn on captions")).not.toBeInTheDocument());
  expect(client.consent.mock.calls[0][1]).toBe(true);
});

test.each([
  ["ERR_DATA_CHANNEL", null],
  ["ERR_ICE_CONNECTION_FAILURE", "The call dropped. You can call again."],
])("after a connected call, a %s error is not reported as a failure to connect", async (code, message) => {
  open("?call=" + ID);
  await join();
  await screen.findAllByText("Waiting for the other person. Share the call link.");
  await admit("offer-1");
  await act(async () => mockPeers[mockPeers.length - 1].handlers.error(Object.assign(new Error("x"), { code })));
  expect(screen.queryByText(/Couldn.t connect the call/)).not.toBeInTheDocument();
  if (message) expect(screen.getByText(message)).toBeVisible();
  else expect(screen.getAllByText("Call ended.")[0]).toBeVisible();
});
