import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

jest.setTimeout(20000);

const mockSockets = [];
const mockPeers = [];
jest.mock("socket.io-client", () => ({
  io: (url, options) => {
    const handlers = {};
    const socket = { url, options, id: "my-call-id", connected: false, handlers,
      on: (name, handler) => { handlers[name] = handler; },
      removeAllListeners: jest.fn(),
      connect: () => { socket.connected = true; handlers.connect(); },
      disconnect: jest.fn(),
      emit: jest.fn(),
      timeout: () => socket,
    };
    mockSockets.push(socket);
    return socket;
  },
}));
jest.mock("simple-peer/simplepeer.min.js", () => function Peer(options) {
  const handlers = {};
  const peer = { options, handlers,
    on: (name, handler) => { handlers[name] = handler; },
    signal: jest.fn(signal => { if (!options.initiator && !signal.delayForTest) handlers.signal({ answer: signal }); }),
    destroy: jest.fn(),
  };
  const senders=options.stream.getTracks().map(track=>({
    track,
    replaceTrack:jest.fn(async function(next){this.track=next;}),
  }));
  peer._pc={getSenders:()=>senders};
  mockPeers.push(peer);
  return peer;
});

const signalingUrl = "http://127.0.0.1:5917";
const signedIn = { authenticated: true, user: { id: "fixture-account", username: "fixture" } };
const authClient = { initialSession: signedIn };
const video = { kind: "video", enabled: true, stop: jest.fn() };
const audio = { kind: "audio", enabled: true, stop: jest.fn() };
let tracks=[video,audio];
const mockStream = {
  getTracks: () => [...tracks],
  getVideoTracks: () => tracks.filter(track=>track.kind==="video"),
  getAudioTracks: () => tracks.filter(track=>track.kind==="audio"),
  removeTrack: track=>{tracks=tracks.filter(item=>item!==track);},
  addTrack: track=>{tracks.push(track);},
};
const capture = jest.fn(async () => mockStream);
beforeEach(() => {
  mockSockets.length = 0;
  mockPeers.length = 0;
  capture.mockClear();
  capture.mockResolvedValue(mockStream);
  tracks=[video,audio];
  video.stop.mockClear();
  audio.stop.mockClear();
  jest.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined);
  video.enabled = audio.enabled = true;
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia: capture }, configurable: true });
});
afterEach(() => jest.restoreAllMocks());

test("off releases physical capture and explicit on reacquires the selected device only",async()=>{
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{signalingUrl}}/></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"Start camera and microphone"}));
  await screen.findByText("Ready to call.");
  fireEvent.click(screen.getByRole("button",{name:"Mute microphone"}));
  expect(audio.stop).toHaveBeenCalledTimes(1);
  expect(video.stop).not.toHaveBeenCalled();
  const replacement={kind:"audio",enabled:true,stop:jest.fn()};
  capture.mockResolvedValueOnce({getTracks:()=>[replacement],getAudioTracks:()=>[replacement]});
  fireEvent.click(screen.getByRole("button",{name:"Unmute microphone"}));
  await screen.findByRole("button",{name:"Mute microphone"});
  expect(capture).toHaveBeenLastCalledWith({audio:true,video:false});
  expect(mockStream.getAudioTracks()).toEqual([replacement]);
  fireEvent.click(screen.getByRole("button",{name:"Mute microphone"}));
  expect(replacement.stop).toHaveBeenCalledTimes(1);
  expect(video.stop).not.toHaveBeenCalled();
});

test("reenabling microphone replaces the existing call sender and leaves permission denial off",async()=>{
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{signalingUrl}}/></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"Start camera and microphone"}));
  await screen.findByText("Ready to call.");
  await act(async()=>mockSockets[0].handlers.calluser({callId:"device-test",from:"other",signal:{offer:"fixture"}}));
  fireEvent.click(screen.getByRole("button",{name:"Answer call"}));
  const sender=mockPeers[0]._pc.getSenders().find(sender=>sender.track===audio);
  act(()=>mockPeers[0].handlers.data("videomeet:camera-off"));
  expect(screen.getByRole("img",{name:"Other participant’s camera is off"})).toBeVisible();
  act(()=>mockPeers[0].handlers.data("videomeet:camera-on"));
  expect(screen.queryByRole("img",{name:"Other participant’s camera is off"})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button",{name:"Mute microphone"}));
  capture.mockRejectedValueOnce(new DOMException("Denied","NotAllowedError"));
  fireEvent.click(screen.getByRole("button",{name:"Unmute microphone"}));
  await screen.findByText("Couldn’t access that device. It remains off.");
  expect(screen.getByRole("button",{name:"Unmute microphone"})).toHaveAttribute("aria-pressed","true");
  const replacement={kind:"audio",enabled:true,stop:jest.fn()};
  capture.mockResolvedValueOnce({getTracks:()=>[replacement],getAudioTracks:()=>[replacement]});
  fireEvent.click(screen.getByRole("button",{name:"Unmute microphone"}));
  await screen.findByRole("button",{name:"Mute microphone"});
  expect(sender.replaceTrack).toHaveBeenCalledWith(replacement);
  expect(mockStream.getAudioTracks()).toEqual([replacement]);
});
test("default and invalid configurations leave the existing sample untouched", () => {
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl: "http://external.invalid" }} /></MemoryRouter>);
  expect(screen.getByRole("heading", { name: "A meeting you can actually use afterward." })).toBeVisible();
  expect(screen.queryByRole("link", { name: /start a room|join a live call/i })).not.toBeInTheDocument();
  expect(capture).not.toHaveBeenCalled();
  expect(mockSockets).toHaveLength(0);
});

test("explicit setup gates synthetic media, handles answer/hang up/call again, and stops media on leave", async () => {
  render(<MemoryRouter initialEntries={["/"]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl }} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("link", { name: "Start a room" }));
  expect(await screen.findByRole("heading", { name: "Live call" }, { timeout: 10000 })).toBeVisible();
  expect(screen.queryByRole("img")).not.toBeInTheDocument();
  expect(screen.queryByText(/generated summary/i)).not.toBeInTheDocument();
  expect(mockSockets).toHaveLength(0);
  expect(capture).not.toHaveBeenCalled();

  fireEvent.click(screen.getByRole("button", { name: "Start camera and microphone" }));
  expect(await screen.findByText("Ready to call.")).toBeVisible();
  expect(capture).toHaveBeenCalledWith({ audio: true, video: true });
  expect(screen.getByLabelText("Your camera").srcObject).toBe(mockStream);
  expect(screen.queryByRole("button", { name: "Captions" })).not.toBeInTheDocument();
  expect(screen.queryByRole("button", { name: "Transcript" })).not.toBeInTheDocument();
  expect(screen.getByLabelText("My call ID")).toHaveValue("my-call-id");
  fireEvent.click(screen.getByRole("button", { name: "Mute microphone" }));
  expect(audio.enabled).toBe(false);
  expect(audio.stop).toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Turn off camera" }));
  expect(video.enabled).toBe(false);
  expect(video.stop).toHaveBeenCalled();

  await act(async () => mockSockets[0].handlers.calluser({ callId: "first", from: "other", signal: { offer: "first" } }));
  fireEvent.click(screen.getByRole("button", { name: "Answer call" }));
  expect(mockSockets[0].emit).toHaveBeenCalledWith("answercall", { callId: "first", signal: { answer: { offer: "first" } } });
  const participantMedia = screen.getByLabelText("Other participant’s video");
  const playParticipant = jest.fn().mockRejectedValueOnce(new DOMException("Autoplay denied", "NotAllowedError")).mockResolvedValueOnce(undefined);
  Object.defineProperty(participantMedia, "play", { value: playParticipant });
  const remote = { synthetic: true };
  await act(async () => mockPeers[0].handlers.stream(remote));
  expect(screen.queryByText("Call connected.")).not.toBeInTheDocument();
  expect(screen.getByText("Call answered. Waiting for the other participant’s media.").closest(".vm-live-connecting")).toBeVisible();
  expect(participantMedia.srcObject).toBe(remote);
  expect(playParticipant).toHaveBeenCalledTimes(1);
  fireEvent.click(await screen.findByRole("button", { name: "Play participant audio and video" }));
  await waitFor(() => expect(screen.queryByRole("button", { name: "Play participant audio and video" })).not.toBeInTheDocument());
  expect(playParticipant).toHaveBeenCalledTimes(2);
  Object.defineProperties(participantMedia, {videoWidth: { value: 640 }, videoHeight: { value: 480 }, currentTime: { value: 0.1 }, paused: { value: false }, readyState: { value: 2 }});
  fireEvent.playing(participantMedia);
  expect(screen.queryByText("Call connected.")).not.toBeInTheDocument();
  await act(async () => mockPeers[0].handlers.connect());
  expect(screen.getByText("Call connected.")).toBeVisible();
  expect(screen.queryByText("Call controls are below.")).not.toBeInTheDocument();
  const sendsBeforePin = mockSockets[0].emit.mock.calls.length;
  const stage = participantMedia.closest("[data-layout]");
  const localVideo = screen.getByLabelText("Your camera");
  const remotePin = screen.getByRole("button", { name: "Unpin other participant’s video" });
  const localPin = screen.getByRole("button", { name: "Pin my video" });
  expect(stage).toHaveAttribute("data-layout", "remote-pinned");
  expect(remotePin).toHaveAttribute("aria-pressed", "true");
  expect(localPin).toHaveAttribute("aria-pressed", "false");
  localPin.focus();
  fireEvent.click(localPin);
  expect(stage).toHaveAttribute("data-layout", "self-pinned");
  expect(remotePin).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByRole("button", { name: "Unpin my video" })).toBe(localPin);
  expect(localPin).toHaveFocus();
  expect(localPin).toHaveAttribute("aria-pressed", "true");
  remotePin.focus();
  fireEvent.click(remotePin);
  expect(stage).toHaveAttribute("data-layout", "remote-pinned");
  expect(screen.getByRole("button", { name: "Unpin other participant’s video" })).toBe(remotePin);
  expect(remotePin).toHaveFocus();
  expect(remotePin).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(remotePin);
  expect(stage).toHaveAttribute("data-layout", "gallery");
  expect(localPin).toHaveAttribute("aria-pressed", "false");
  expect(screen.getByLabelText("Other participant’s video")).toBe(participantMedia);
  expect(screen.getByLabelText("Your camera")).toBe(localVideo);
  expect(participantMedia.srcObject).toBe(remote);
  expect(localVideo.srcObject).toBe(mockStream);
  expect(mockSockets[0].emit).toHaveBeenCalledTimes(sendsBeforePin);
  await act(async () => mockSockets[0].handlers.callended({ callId: "unrelated" }));
  expect(screen.getByText("Call connected.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Hang up" }));
  expect(screen.getByText("Call ended. You can call again.")).toBeVisible();
  expect(mockPeers[0].destroy).toHaveBeenCalledTimes(1);
  expect(mockSockets[0].emit).toHaveBeenCalledWith("endcall", { callId: "first" });
  expect(screen.queryByLabelText("Other participant’s video")).not.toBeInTheDocument();
  expect(participantMedia.srcObject).toBeNull();

  jest.useFakeTimers();
  await act(async () => mockSockets[0].handlers.calluser({ callId: "second", from: "other", signal: { offer: "second" } }));
  fireEvent.click(screen.getByRole("button", { name: "Answer call" }));
  expect(mockPeers).toHaveLength(2);
  expect(capture).toHaveBeenCalledTimes(1);
  act(() => jest.advanceTimersByTime(24999));
  expect(screen.getByText("Call answered. Waiting for the other participant’s media.")).toBeVisible();
  act(() => jest.advanceTimersByTime(1));
  jest.useRealTimers();
  expect(mockPeers[1].destroy).toHaveBeenCalledTimes(1);
  expect(mockSockets[0].emit).toHaveBeenCalledWith("endcall", { callId: "second" });
  expect(screen.getByText("The call was answered, but audio and video didn’t connect. You can try again.")).toBeVisible();
  fireEvent.change(screen.getByLabelText("Participant call ID"), { target: { value: "next-call-id" } });
  expect(screen.getByRole("button", { name: "Call participant" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Stop live setup" }));
  await waitFor(() => expect(mockSockets[0].disconnect).toHaveBeenCalledTimes(1));
  expect(video.stop).toHaveBeenCalled();
  expect(audio.stop).toHaveBeenCalled();
  expect(screen.getByRole("button", { name: "Start camera and microphone" })).toBeVisible();
});

test("the caller gets the full media timeout after a late answer, and unanswered calls end separately", async () => {
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl }} /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Start camera and microphone" }));
  expect(await screen.findByText("Ready to call.")).toBeVisible();
  Object.defineProperty(window, "crypto", { configurable: true, value: { randomUUID: jest.fn(() => "test-call-id") } });
  jest.useFakeTimers();
  try {
    fireEvent.change(screen.getByLabelText("Participant call ID"), { target: { value: "other" } });
    fireEvent.click(screen.getByRole("button", { name: "Call participant" }));
    act(() => mockPeers[0].handlers.signal({ offer: "first" }));
    const offer = mockSockets[0].emit.mock.calls.find(([name]) => name === "calluser");
    act(() => offer[2](null, { ok: true }));
    act(() => jest.advanceTimersByTime(40000));
    expect(screen.getByText("Calling. Waiting for an answer.")).toBeVisible();
    act(() => mockSockets[0].handlers.callaccepted({ callId: offer[1].callId, signal: { answer: "first" } }));
    act(() => jest.advanceTimersByTime(24999));
    expect(screen.getByText("Call answered. Waiting for the other participant’s media.")).toBeVisible();
    act(() => jest.advanceTimersByTime(1));
    expect(screen.getByText(/audio and video didn’t connect/)).toBeVisible();

    fireEvent.click(screen.getByRole("button", { name: "Call participant" }));
    act(() => jest.advanceTimersByTime(60000));
    expect(screen.getByText("No answer. You can call again.")).toBeVisible();
  } finally {
    jest.useRealTimers();
    delete window.crypto;
  }
});

test("answer immediately acknowledges a tap while WebRTC gathers candidates", async () => {
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl }} /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Start camera and microphone" }));
  expect(await screen.findByText("Ready to call.")).toBeVisible();
  act(() => mockSockets[0].handlers.calluser({ callId: "slow", from: "other", signal: { delayForTest: true } }));
  fireEvent.click(screen.getByRole("button", { name: "Answer call" }));
  expect(screen.getByRole("button", { name: "Answering…" })).toBeDisabled();
  expect(screen.getByRole("status")).toHaveTextContent("Answering call.");
  expect(mockSockets[0].emit).not.toHaveBeenCalledWith("answercall", expect.anything());
  act(() => mockPeers[0].handlers.signal({ answer: "ready" }));
  expect(screen.getByRole("status")).toHaveTextContent("Call answered.");
  expect(mockSockets[0].emit).toHaveBeenCalledWith("answercall", {callId: "slow", signal: { answer: "ready" }});
});

test("transport alone cannot mark a first call ready or cancel the missing-video deadline", async () => {
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl }} /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button", { name: "Start camera and microphone" }));
  await screen.findByText("Ready to call.");
  jest.useFakeTimers();
  try {
    act(() => mockSockets[0].handlers.calluser({callId:"no-picture",from:"other",signal:{offer:"first"}}));
    fireEvent.click(screen.getByRole("button", { name: "Answer call" }));
    act(() => mockPeers[0].handlers.connect());
    act(() => mockPeers[0].handlers.stream({synthetic:true}));
    fireEvent.playing(screen.getByLabelText("Other participant’s video"));
    expect(screen.getByText("Call answered. Waiting for the other participant’s media.").closest(".vm-live-connecting")).toBeVisible();
    expect(screen.queryByText("Call connected.")).not.toBeInTheDocument();
    act(() => jest.advanceTimersByTime(25000));
    expect(screen.getByRole("status")).toHaveTextContent("audio and video didn’t connect");
    expect(mockPeers[0].destroy).toHaveBeenCalledTimes(1);
    expect(screen.queryByLabelText("Other participant’s video")).not.toBeInTheDocument();
  } finally { jest.useRealTimers(); }
});

test("a late presented frame permits connection; stale frame after hang-up cannot validate redial", async () => {
  const callbacks = new Map();
  Object.defineProperties(HTMLVideoElement.prototype,{
    requestVideoFrameCallback:{configurable:true,value:function(cb){ callbacks.set(this,cb); return 1; }},
    cancelVideoFrameCallback:{configurable:true,value:jest.fn()},
  });
  const setDimensions = element => Object.defineProperties(element,{videoWidth:{value:640},videoHeight:{value:480}});
  const healthy = () => ({getVideoTracks:()=>[{readyState:"live",muted:false}]});
  try {
    render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl }} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button",{name:"Start camera and microphone"}));
    await screen.findByText("Ready to call.");
    jest.useFakeTimers();
    const accept = id => {
      act(() => mockSockets[0].handlers.calluser({callId:id,from:"other",signal:{offer:id}}));
      fireEvent.click(screen.getByRole("button",{name:"Answer call"}));
      const peer=mockPeers.at(-1);
      act(() => peer.handlers.connect());
      act(() => peer.handlers.stream(healthy()));
      const videoEl=screen.getByLabelText("Other participant’s video");
      setDimensions(videoEl);
      return callbacks.get(videoEl);
    };
    const first=accept("cold");
    act(() => jest.advanceTimersByTime(22000));
    expect(screen.getByText("Call answered. Waiting for the other participant’s media.").closest(".vm-live-connecting")).toBeVisible();
    act(() => first());
    expect(screen.getByText("Call connected.")).toBeVisible();
    act(() => jest.advanceTimersByTime(6000));
    expect(screen.getByText("Call connected.")).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Pin my video" }));
    expect(screen.getByLabelText("Your camera").closest("[data-layout]")).toHaveAttribute("data-layout", "self-pinned");
    expect(screen.getByRole("button", { name: "Pin other participant’s video" })).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(screen.getByRole("button", { name: "Pin other participant’s video" }));
    expect(screen.getByLabelText("Your camera").closest("[data-layout]")).toHaveAttribute("data-layout", "remote-pinned");
    fireEvent.click(screen.getByRole("button",{name:"Hang up"}));
    const second=accept("reverse");
    act(() => first());
    expect(screen.queryByText("Call connected.")).not.toBeInTheDocument();
    act(() => second());
    expect(screen.getByText("Call connected.")).toBeVisible();
    expect(screen.getByLabelText("Your camera").closest("[data-layout]")).toHaveAttribute("data-layout", "remote-pinned");
    expect(screen.getByRole("button", { name: "Pin my video" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Unpin other participant’s video" })).toHaveAttribute("aria-pressed", "true");
  } finally {
    jest.useRealTimers();
    delete HTMLVideoElement.prototype.requestVideoFrameCallback;
    delete HTMLVideoElement.prototype.cancelVideoFrameCallback;
  }
});

test("public pilot requests a relay and a fresh frame-only ticket after consent, then passes TURN to the peer", async () => {
  const relayConfig={iceTransportPolicy:"relay",iceServers:[{urls:["turns:global.turn.getbaton.io:443?transport=tcp"],username:"synthetic",credential:"synthetic"}]};
  const prepareRelay=jest.fn(async()=>({relayConfig,readyAt:Date.now(),expiresAt:Date.now()+10000}));
  const getSocketTicket=jest.fn(async()=>"A".repeat(43));
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{
    signalingUrl:"https://videomeet-portfolio-accounts.onrender.com",prepareRelay,getSocketTicket,
  }} /></MemoryRouter>);
  const start=await screen.findByRole("button",{name:"Start camera and microphone"});
  expect(prepareRelay).not.toHaveBeenCalled();
  expect(getSocketTicket).not.toHaveBeenCalled();
  expect(capture).not.toHaveBeenCalled();
  expect(mockSockets).toHaveLength(0);
  fireEvent.click(start);
  await screen.findByText("Ready to call.");
  expect(prepareRelay).toHaveBeenCalledTimes(1);
  expect(getSocketTicket).toHaveBeenCalledTimes(1);
  expect(mockSockets[0].url).toBe("https://videomeet-portfolio-accounts.onrender.com");
  expect(mockSockets[0].options).toMatchObject({transports:["websocket"],upgrade:false,reconnection:false,auth:{ticket:"A".repeat(43)}});
  expect(mockSockets[0].options).not.toHaveProperty("query");
  expect(mockSockets[0].options).not.toHaveProperty("withCredentials");
  act(()=>mockSockets[0].handlers.calluser({callId:"fixture",from:"other",signal:{offer:"fixture"}}));
  fireEvent.click(screen.getByRole("button",{name:"Answer call"}));
  expect(mockPeers[0].options.config).toEqual(relayConfig);
  fireEvent.click(screen.getByRole("button",{name:"Stop live setup"}));
  expect(mockSockets[0].disconnect).toHaveBeenCalledTimes(1);
});

test("a denied public relay never mints a ticket or requests media", async()=>{
  const prepareRelay=jest.fn(async()=>{throw Object.assign(new Error("fixture"),{code:"pilot_at_capacity"});});
  const getSocketTicket=jest.fn();
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{
    signalingUrl:"https://videomeet-portfolio-accounts.onrender.com",prepareRelay,getSocketTicket,
  }} /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"Start camera and microphone"}));
  expect(await screen.findByRole("alert")).toHaveTextContent("The two pilot seats are in use");
  expect(getSocketTicket).not.toHaveBeenCalled();
  expect(capture).not.toHaveBeenCalled();
  expect(mockSockets).toHaveLength(0);
});

test("public timer uses the shorter server call deadline, warns once, and ends clearly",async()=>{
  const relayConfig={iceTransportPolicy:"relay",iceServers:[]};
  const prepareRelay=jest.fn(async()=>({relayConfig,readyAt:Date.now(),expiresAt:Date.now()+135_000}));
  const getSocketTicket=jest.fn(async()=>"A".repeat(43));
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{
    signalingUrl:"https://videomeet-portfolio-accounts.onrender.com",prepareRelay,getSocketTicket,
  }} /></MemoryRouter>);
  const start=await screen.findByRole("button",{name:"Start camera and microphone"});
  expect(screen.queryByRole("timer")).not.toBeInTheDocument();
  fireEvent.click(start);
  await screen.findByText("Ready to call.");
  expect(screen.getByRole("timer")).toHaveTextContent("Your setup time left: 2:15");
  jest.useFakeTimers();
  try {
    const expiresAt=Date.now()+62_000;
    act(()=>mockSockets[0].handlers.calluser({callId:"soon",from:"fixture",signal:{offer:"fixture"},expiresAt}));
    expect(screen.getByRole("timer")).toHaveAttribute("aria-live","off");
    expect(screen.getByRole("timer")).toHaveTextContent("Call time left: 1:02");
    expect(screen.queryByText("This call ends in a minute or less.")).not.toBeInTheDocument();
    act(()=>jest.advanceTimersByTime(2000));
    const warning=screen.getByText("This call ends in a minute or less.");
    act(()=>jest.advanceTimersByTime(9000));
    expect(screen.getByText("This call ends in a minute or less.")).toBe(warning);
    expect(screen.getByRole("timer")).toHaveTextContent("Call time left: 0:51");
    act(()=>jest.advanceTimersByTime(51_000));
    expect(screen.getByText("The call time limit was reached. The call ended.")).toBeVisible();
    expect(screen.getByRole("timer")).toHaveTextContent("Your setup time left:");
    expect(screen.queryByRole("button",{name:"Answer call"})).not.toBeInTheDocument();
  } finally {jest.useRealTimers();}
});

test("public caller uses server ack, does not lengthen a deadline on later accept, and respects server expiry",async()=>{
  const prepareRelay=jest.fn(async()=>({relayConfig:{iceTransportPolicy:"relay",iceServers:[]},
    readyAt:Date.now(),expiresAt:Date.now()+180_000}));
  const getSocketTicket=jest.fn(async()=>"A".repeat(43));
  render(<MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{
    signalingUrl:"https://videomeet-portfolio-accounts.onrender.com",prepareRelay,getSocketTicket,
  }} /></MemoryRouter>);
  fireEvent.click(await screen.findByRole("button",{name:"Start camera and microphone"}));
  await screen.findByText("Ready to call.");
  const prior=Object.getOwnPropertyDescriptor(window,"crypto");
  Object.defineProperty(window,"crypto",{configurable:true,value:{randomUUID:()=>"caller-fixture"}});
  jest.useFakeTimers();
  try {
    fireEvent.change(screen.getByLabelText("Participant call ID"),{target:{value:"other"}});
    fireEvent.click(screen.getByRole("button",{name:"Call participant"}));
    act(()=>mockPeers[0].handlers.signal({offer:"fixture"}));
    const offer=mockSockets[0].emit.mock.calls.find(([name])=>name==="calluser");
    expect(offer[1]).not.toHaveProperty("expiresAt");
    act(()=>offer[2](null,{ok:true,expiresAt:Date.now()+91_000}));
    expect(screen.getByRole("timer")).toHaveTextContent("Call time left: 1:31");
    act(()=>mockSockets[0].handlers.callaccepted({callId:"caller-fixture",signal:{answer:"fixture"},expiresAt:Date.now()+120_000}));
    expect(screen.getByRole("timer")).toHaveTextContent("Call time left: 1:31");
    act(()=>mockSockets[0].handlers.callended({callId:"earlier-call",reason:"expired"}));
    expect(screen.getByRole("timer")).toHaveTextContent("Call time left: 1:31");
    act(()=>mockSockets[0].handlers.callended({callId:"caller-fixture",reason:"expired"}));
    expect(screen.getByText("The call time limit was reached. The call ended.")).toBeVisible();
    expect(mockPeers[0].destroy).toHaveBeenCalledTimes(1);
  } finally {
    jest.useRealTimers();
    if(prior)Object.defineProperty(window,"crypto",prior);else delete window.crypto;
  }
});

test("authorized caption presentation does not show text before consent and closes the optional drawer without changing the call", async () => {
  const captionCapability = { available: true, consentRequested: true, enabled: false,
    segments: [{ id: "fictional-line", speaker: "Other participant", time: "00:02", text: "Fictional caption line." }],
    onAllow: jest.fn(), onDecline: jest.fn(), onToggle: jest.fn() };
  const view = () => <MemoryRouter initialEntries={["/screening/live"]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl, captionCapability }} /></MemoryRouter>;
  const { rerender } = render(view());
  expect(screen.queryByRole("button", { name: "Captions" })).not.toBeInTheDocument();
  fireEvent.click(await screen.findByRole("button", { name: "Start camera and microphone" }));
  await screen.findByText("Ready to call.");
  act(() => mockSockets[0].handlers.calluser({ callId: "captions-call", from: "other", signal: { offer: "fixture" } }));
  fireEvent.click(screen.getByRole("button", { name: "Answer call" }));
  fireEvent.click(screen.getByRole("button", { name: "Transcript" }));
  expect(screen.getByRole("complementary", { name: "Transcript" })).toBeVisible();
  expect(screen.queryByText("Fictional caption line.")).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("button", { name: "Not now" }));
  fireEvent.click(screen.getByRole("button", { name: "Allow captions" }));
  expect(captionCapability.onDecline).toHaveBeenCalledTimes(1);
  expect(captionCapability.onAllow).toHaveBeenCalledTimes(1);
  captionCapability.enabled = true;
  captionCapability.consentRequested = false;
  rerender(view());
  expect(screen.getAllByText("Fictional caption line.")).toHaveLength(2);
  expect(screen.getAllByText("Fictional caption line.").some(line => line.closest(".sr-live-canvas"))).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Close transcript" }));
  expect(screen.queryByRole("complementary", { name: "Transcript" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Transcript" })).toHaveFocus();
  expect(screen.getByRole("button", { name: "Hang up" })).toBeEnabled();
  fireEvent.click(screen.getByRole("button", { name: "Hang up" }));
  expect(screen.queryByText("Fictional caption line.")).not.toBeInTheDocument();
});
