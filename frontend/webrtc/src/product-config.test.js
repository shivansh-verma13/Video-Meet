import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { loadVideoMeetConfig, NETLIFY_ACCOUNT_ORIGIN } from "./product-config.js";

const origin = "https://videomeet.example.invalid";
const json = (data, status = 200) => ({
  ok: status < 400, status,
  headers: { get: () => "application/json; charset=utf-8" },
  json: async () => data,
});

test("offline or unconfigured builds leave all real clients off", async () => {
  const fetchImpl = jest.fn().mockResolvedValue(json({ mode: "preview" }));
  expect(await loadVideoMeetConfig({ offline: true, origin, fetchImpl })).toEqual({});
  expect(fetchImpl).not.toHaveBeenCalled();
  expect(await loadVideoMeetConfig({ origin, fetchImpl })).toEqual({});
  fetchImpl.mockResolvedValue({ ...json({ mode: "product" }), headers: { get: () => "text/html" } });
  expect(await loadVideoMeetConfig({ origin, fetchImpl })).toEqual({});
  fetchImpl.mockRejectedValue(new Error("offline"));
  expect(await loadVideoMeetConfig({ origin, fetchImpl })).toEqual({});
});

test("the actual home route leads to the sample without contacting legacy calling services", () => {
  render(<MemoryRouter initialEntries={["/"]}><App /></MemoryRouter>);
  expect(screen.getByRole("heading", { name: "A meeting you can actually use afterward." })).toBeVisible();
  expect(screen.queryByRole("link", { name: /start a room|join a live call/i })).not.toBeInTheDocument();
});

test("product routes require same-origin VideoMeet signup before camera setup and do not require Notes", async () => {
  const fetchImpl = jest.fn()
    .mockResolvedValueOnce(json({ mode: "product", notesOrigin: "https://notes.example.invalid" }))
    .mockResolvedValueOnce(json({ authenticated: false }))
    .mockResolvedValueOnce(json({ authenticated: true, user: { id: "opaque", username: "example-user" } }, 201));
  const props = await loadVideoMeetConfig({ origin, fetchImpl });
  expect(props.liveCallConfig).toEqual({ signalingUrl: origin });
  expect(props.exportClient).toBeUndefined();
  expect(fetchImpl).toHaveBeenCalledWith("/videomeet/config", expect.objectContaining({
    credentials: "same-origin", cache: "no-store", redirect: "error",
  }));
  // Starting a call creates a server-side link; the backend call is stubbed here.
  const createCall = jest.fn().mockResolvedValue({ callId: "A".repeat(22), expiresAt: Date.now() + 3_600_000 });
  render(<MemoryRouter initialEntries={["/"]}><App {...props} liveCallConfig={{ ...props.liveCallConfig, createCall }} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("link", { name: "Start a room" }));
  expect(await screen.findByRole("heading", { name: "Sign in to join a live call" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Start camera and microphone" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Sign in to VideoMeet" }));
  fireEvent.click(screen.getByRole("link", { name: "Create a VideoMeet account" }));
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "example-user" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "fictional-2026" } });
  fireEvent.click(screen.getByRole("button", { name: "Create a VideoMeet account" }));
  // Signing up from the live gate returns to where the person was headed.
  expect(await screen.findByRole("button", { name: "Start camera and microphone" }, { timeout: 10000 })).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "Back to Home" }));
  expect(await screen.findByRole("heading", { level: 1, name: /example-user/ })).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Start a call" }));
  expect(await screen.findByRole("button", { name: "Start camera and microphone" })).toBeVisible();
  expect(createCall).toHaveBeenCalledTimes(1);
  expect(screen.getByText("Call link")).toBeVisible();
  expect(fetchImpl.mock.calls.map(([path]) => path)).toEqual(["/videomeet/config", "/auth/session", "/auth/signup"]);
});

test("product Notes view cannot simulate a successful write", () => {
  render(<MemoryRouter initialEntries={["/screening/notes"]}><App productMode /></MemoryRouter>);
  expect(screen.getByText(/Saving to Notes isn’t available/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /Connect Notes|Confirm save/ })).not.toBeInTheDocument();
});

test("auth-only product keeps real sign-in and never mounts live capture", async () => {
  const identity={authenticated:true,user:{id:"fictional-id",username:"fictional"}};
  const fetchImpl=jest.fn()
    .mockResolvedValueOnce(json({mode:"product",callMode:"off",signupEnabled:false,accountDeletionEnabled:false}))
    .mockResolvedValueOnce(json({authenticated:false}))
    .mockResolvedValueOnce(json(identity));
  const props=await loadVideoMeetConfig({origin,fetchImpl});
  expect(props.liveCallConfig.signalingUrl).toBeNull();
  const capture=jest.fn();
  const prior=Object.getOwnPropertyDescriptor(navigator,"mediaDevices");
  Object.defineProperty(navigator,"mediaDevices",{value:{getUserMedia:capture},configurable:true});
  try {
    render(<MemoryRouter initialEntries={["/screening/live"]}><App {...props}/></MemoryRouter>);
    await screen.findByRole("heading",{name:"A meeting you can actually use afterward."});
    expect(screen.queryByRole("link",{name:/start a room|join a live call/i})).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("link",{name:"Sign in"}));
    await waitFor(() => expect(screen.getByRole("button",{name:"Sign in to VideoMeet"})).toBeEnabled());
    expect(screen.queryByRole("link",{name:"Create a VideoMeet account"})).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Username"),{target:{value:"fictional"}});
    fireEvent.change(screen.getByLabelText("Password"),{target:{value:"fictional-demo"}});
    fireEvent.click(screen.getByRole("button",{name:"Sign in to VideoMeet"}));
    expect(await screen.findByRole("heading",{level:1,name:/fictional/})).toBeVisible();
    fireEvent.click(screen.getByRole("link",{name:"Account"}));
    expect(await screen.findByRole("heading",{level:1,name:"VideoMeet account"})).toBeVisible();
    expect(screen.getByText(/Notes has its own sign-in/)).toBeVisible();
    expect(screen.queryByText("Delete VideoMeet account")).not.toBeInTheDocument();
    expect(fetchImpl.mock.calls.map(([path])=>path)).toEqual(["/videomeet/config","/auth/session","/auth/login"]);
    expect(capture).not.toHaveBeenCalled();
  } finally {
    if(prior)Object.defineProperty(navigator,"mediaDevices",prior);else delete navigator.mediaDevices;
  }
});

test("advertised deletion requires exact password payload, and failure does not sign out", async () => {
  const fetchImpl=jest.fn()
    .mockResolvedValueOnce(json({mode:"product",callMode:"off",signupEnabled:true,accountDeletionEnabled:true}))
    .mockResolvedValueOnce(json({authenticated:true,user:{id:"fictional-id",username:"fictional"}}))
    .mockResolvedValueOnce(json({},401))
    .mockResolvedValueOnce({ok:true,status:204});
  const props=await loadVideoMeetConfig({origin,fetchImpl});
  render(<MemoryRouter initialEntries={["/screening/account"]}><App {...props}/></MemoryRouter>);
  fireEvent.click(await screen.findByText("Delete VideoMeet account",{exact:true}));
  expect(fetchImpl).toHaveBeenCalledTimes(2);
  const confirmation=screen.getByLabelText("Confirm with your VideoMeet password");
  const submit=screen.getByRole("button",{name:"Permanently delete my VideoMeet account"});
  fireEvent.change(confirmation,{target:{value:"fictional-wrong"}});
  fireEvent.click(submit);
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t confirm account deletion");
  expect(screen.getAllByText("fictional").length).toBeGreaterThan(0);
  expect(confirmation).toHaveValue("");
  fireEvent.change(confirmation,{target:{value:"fictional-confirmation"}});
  fireEvent.click(submit);
  expect(await screen.findByText("Your VideoMeet account was deleted. Your Notes account was not changed.")).toBeVisible();
  expect(screen.queryByText("Delete VideoMeet account",{exact:true})).not.toBeInTheDocument();
  expect(fetchImpl).toHaveBeenLastCalledWith("/auth/delete-account",expect.objectContaining({method:"POST",credentials:"include",redirect:"error",body:'{"password":"fictional-confirmation"}'}));
});

test("portfolio sample Leave meeting and review links still reach the sample recap", () => {
  render(<MemoryRouter initialEntries={["/screening/call"]}><App portfolio={{}}/></MemoryRouter>);
  fireEvent.click(screen.getByRole("link",{name:"Leave meeting"}));
  expect(screen.getByRole("heading",{level:1,name:"The meeting record."})).toBeVisible();
});

test("static portfolio sign-in never renders a password field, even if passed product flags", () => {
  render(<MemoryRouter initialEntries={["/screening/sign-in"]}><App portfolio={{}} productMode signupEnabled accountDeletionEnabled/></MemoryRouter>);
  expect(screen.getByText(/Public sign-in isn’t available/)).toBeVisible();
  expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
  expect(screen.getByRole("link",{name:"Try a sample meeting"})).toBeVisible();
});

test("signed Netlify mode keeps calls off and never silently falls back to the sample", async () => {
  const origin = NETLIFY_ACCOUNT_ORIGIN;
  const valid = {mode:"product",callMode:"off",signupEnabled:true,accountDeletionEnabled:true};
  const fetchImpl = jest.fn().mockResolvedValue(json(valid));
  const cfg = await loadVideoMeetConfig({origin, fetchImpl, requireNetlifyAuth:true});
  expect(cfg).toMatchObject({productMode:true,liveCallConfig:{signalingUrl:null},signupEnabled:true,accountDeletionEnabled:true});
  expect(fetchImpl).toHaveBeenCalledWith("/videomeet/config",expect.objectContaining({credentials:"same-origin",redirect:"error",cache:"no-store"}));
  await expect(loadVideoMeetConfig({origin,fetchImpl:async()=>({ok:false}),requireNetlifyAuth:true})).rejects.toThrow("VIDEOMEET_ACCOUNTS_UNAVAILABLE");
  await expect(loadVideoMeetConfig({origin,fetchImpl:async()=>json({...valid,callMode:"public-pilot"}),requireNetlifyAuth:true})).rejects.toThrow("VIDEOMEET_ACCOUNTS_UNAVAILABLE");
  await expect(loadVideoMeetConfig({origin:"https://deploy-preview-1--videomeeet.netlify.app",fetchImpl,requireNetlifyAuth:true})).rejects.toThrow("VIDEOMEET_ACCOUNTS_UNAVAILABLE");
  expect(fetchImpl).toHaveBeenCalledTimes(1);
});

test("review build alone and exact signed public relay bootstrap jointly gate live setup",async()=>{
  const origin=NETLIFY_ACCOUNT_ORIGIN;
  const setup={mode:"product",callMode:"public-pilot",relayMode:"public-pilot",signal:"fake",
    signalingOrigin:"https://videomeet-portfolio-accounts.onrender.com",signalingTransport:"websocket-ticket",signupEnabled:true};
  const fetchImpl=jest.fn(async()=>json(setup));
  const safe=await loadVideoMeetConfig({origin,fetchImpl,requireNetlifyAuth:true});
  expect(safe.signupEnabled).toBe(true);
  expect(safe.liveCallConfig.signalingUrl).toBeNull();
  const enabled=await loadVideoMeetConfig({origin,fetchImpl,requireNetlifyAuth:true,allowPublicCalling:true});
  expect(enabled.liveCallConfig).toMatchObject({signalingUrl:setup.signalingOrigin,
    prepareRelay:expect.any(Function),getSocketTicket:expect.any(Function)});
  expect(fetchImpl.mock.calls.every(([path])=>path==="/videomeet/config")).toBe(true);
});

const localOrigin = "http://127.0.0.1:5055";
const localConfig = { mode: "product", callMode: "local-test", signupEnabled: true, callLinksEnabled: true, publicMeetingAI: true,
  recapDraftsEnabled: true, localMeetingAI: true, localIceServers: [] };

test("local mode wires call links, meeting AI, recaps and ICE only from the fields the server advertises", async () => {
  const fetchImpl = jest.fn().mockResolvedValue(json(localConfig));
  const props = await loadVideoMeetConfig({ origin: localOrigin, fetchImpl });
  expect(props.signupEnabled).toBe(true);
  expect(props.liveCallConfig).toMatchObject({ signalingUrl: localOrigin, localRelayConfig: { iceServers: [] } });
  const live = props.liveCallConfig;
  expect(typeof live.createCall).toBe("function");
  expect(live.publicCaptionRuntime.createCapture).toEqual(expect.any(Function));
  expect(live.publicHistoryClient).toMatchObject({ recapDrafts: true, notesOrigin: null });
  expect(typeof live.recapClient.approve).toBe("function");
  expect(live.getSocketTicket).toBeUndefined();
  expect(live.prepareRelay).toBeUndefined();
  fetchImpl.mockResolvedValueOnce(json({ callId: "A".repeat(22), expiresAt: 1234567890123 }, 201));
  await expect(live.createCall()).resolves.toEqual({ callId: "A".repeat(22), expiresAt: 1234567890123 });
  expect(fetchImpl).toHaveBeenLastCalledWith("/videomeet/calls", expect.objectContaining({ method: "POST", credentials: "same-origin" }));
});

test("local mode offers only the features the server leaves on, and other modes are unchanged", async () => {
  const off = await loadVideoMeetConfig({ origin: localOrigin, fetchImpl: jest.fn().mockResolvedValue(json({ ...localConfig, publicMeetingAI: false, recapDraftsEnabled: false, localIceServers: undefined })) });
  expect(off.liveCallConfig.publicCaptionRuntime).toBeUndefined();
  expect(off.liveCallConfig.publicHistoryClient).toBeUndefined();
  expect(off.liveCallConfig.localRelayConfig).toBeUndefined();
  const noRecap = await loadVideoMeetConfig({ origin: localOrigin, fetchImpl: jest.fn().mockResolvedValue(json({ ...localConfig, recapDraftsEnabled: false })) });
  expect(noRecap.liveCallConfig.recapClient).toBeUndefined();
  expect(noRecap.liveCallConfig.publicHistoryClient.recapDrafts).toBe(false);
  const plain = await loadVideoMeetConfig({ origin: localOrigin, fetchImpl: jest.fn().mockResolvedValue(json({ mode: "product", callMode: "local-test" })) });
  expect(plain.liveCallConfig).toEqual({ signalingUrl: localOrigin });
});

test("the hosted pilot connects recap drafts only when the server advertises them", async () => {
  const setup = { mode: "product", callMode: "public-pilot", relayMode: "public-pilot", publicMeetingAI: true,
    signalingOrigin: "https://videomeet-portfolio-accounts.onrender.com", signalingTransport: "websocket-ticket" };
  const load = async config => (await loadVideoMeetConfig({ origin: NETLIFY_ACCOUNT_ORIGIN, requireNetlifyAuth: true,
    allowPublicCalling: true, fetchImpl: jest.fn().mockResolvedValue(json(config)) })).liveCallConfig;
  const off = await load(setup);
  expect(off.recapClient).toBeUndefined();
  expect(off.publicHistoryClient.recapDrafts).toBeUndefined();
  const on = await load({ ...setup, recapDraftsEnabled: true });
  expect(typeof on.recapClient.approve).toBe("function");
  expect(on.recapClient.local).toBeUndefined();
  expect(on.publicHistoryClient.recapDrafts).toBe(true);
  expect(on.createCall).toBeUndefined();
});
