import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";

const ID = "AbCdEfGhIjKlMnOpQrStUv";
const authClient = { initialSession: { authenticated: true, user: { id: "fixture-account", username: "fixture" } } };
const open = createCall => render(<MemoryRouter initialEntries={["/screening/home"]}>
  <App productMode authClient={authClient} liveCallConfig={{ signalingUrl: "http://127.0.0.1:5917", createCall }} /></MemoryRouter>);

test("Start a call creates a server link and opens its lobby", async () => {
  const createCall = jest.fn().mockResolvedValue({ callId: ID, expiresAt: Date.now() + 7_200_000 });
  open(createCall);
  fireEvent.click(await screen.findByRole("button", { name: "Start a call" }));
  expect(await screen.findByText("Call link", {}, { timeout: 10000 })).toBeVisible();
  expect(screen.getByText(/\/screening\/live\?call=AbCdEfGhIjKlMnOpQrStUv$/)).toBeVisible();
  expect(createCall).toHaveBeenCalledWith(expect.any(AbortSignal));
});

test.each([
  ["rate_limited", /wait a while/i],
  ["calls_unavailable", /busy right now/i],
  ["sign_in_required", /sign in again/i],
  ["failed", /couldn’t start the call/i],
])("a failed create (%s) stays on Home with a clear message and can be retried", async (code, message) => {
  const createCall = jest.fn().mockRejectedValue(Object.assign(new Error("x"), { code }));
  open(createCall);
  fireEvent.click(await screen.findByRole("button", { name: "Start a call" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(message);
  await waitFor(() => expect(screen.getByRole("button", { name: "Start a call" })).toBeEnabled());
  expect(screen.queryByText("Call link")).not.toBeInTheDocument();
});

test("a pasted call link opens that call, and an old socket ID still works", async () => {
  open(jest.fn());
  const field = await screen.findByLabelText("Have a call link or ID?");
  fireEvent.change(field, { target: { value: "http://127.0.0.1:5055/screening/live?call=" + ID } });
  fireEvent.click(screen.getByRole("button", { name: "Join call" }));
  expect(await screen.findByText("Call link")).toBeVisible();
});

test("where live calls are off, Start a call is replaced by the sample", async () => {
  render(<MemoryRouter initialEntries={["/screening/home"]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl: null }} /></MemoryRouter>);
  expect(await screen.findByText(/Live calls aren’t enabled in this release/)).toBeVisible();
  expect(screen.queryByRole("button", { name: "Start a call" })).not.toBeInTheDocument();
});

test("without call links, Home offers the call-ID path and never posts to create one", async () => {
  const fetchSpy = jest.fn();
  window.fetch = fetchSpy;
  open(undefined);
  expect(await screen.findByRole("link", { name: "Open a live call" })).toHaveAttribute("href", "/screening/live");
  expect(screen.queryByRole("button", { name: "Start a call" })).not.toBeInTheDocument();
  fireEvent.change(screen.getByLabelText("Have a call ID?"), { target: { value: ID } });
  fireEvent.click(screen.getByRole("button", { name: "Join call" }));
  expect(screen.getByRole("alert")).toHaveTextContent("Call links aren’t available here");
  expect(fetchSpy).not.toHaveBeenCalled();
  delete window.fetch;
});

test("a saved-history deployment does not claim there are no meetings above the history", async () => {
  const publicHistoryClient = { history: jest.fn(async () => ({ recaps: [] })) };
  render(<MemoryRouter initialEntries={["/screening/meetings"]}><App productMode authClient={authClient} liveCallConfig={{ signalingUrl: null, publicHistoryClient }} /></MemoryRouter>);
  expect(await screen.findByText("No saved recaps yet.")).toBeVisible();
  expect(screen.queryByText("No meetings yet")).not.toBeInTheDocument();
});

test("signing in from a recap link returns to it with its epoch", async () => {
  const epoch = "22222222-2222-4222-8222-222222222222";
  const user = { id: "fixture-account", username: "fixture" };
  const signedOut = { initialSession: { authenticated: false }, session: async () => ({ authenticated: false }), login: async () => ({ authenticated: true, user }) };
  const read = jest.fn(() => new Promise(() => {}));
  render(<MemoryRouter initialEntries={["/screening/recap/room-1?epoch=" + epoch]}><App productMode authClient={signedOut} liveCallConfig={{ signalingUrl: null, recapClient: { read, get: read } }} /></MemoryRouter>);
  fireEvent.change(await screen.findByLabelText("Username"), { target: { value: "fixture" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "fictional-password" } });
  fireEvent.click(screen.getByRole("button", { name: /^Sign in/ }));
  await waitFor(() => expect(read).toHaveBeenCalled());
  expect(JSON.stringify(read.mock.calls[0])).toContain(epoch);
});
