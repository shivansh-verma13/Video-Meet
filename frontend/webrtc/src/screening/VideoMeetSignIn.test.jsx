import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import VideoMeetSignIn, { useVideoMeetSession } from "./VideoMeetSignIn";
import AccountScreen from "../shell/AccountScreen";
import { createSampleVideoMeetAuth, createVideoMeetAuth } from "./videoMeetAuth";

function Harness({ client }) {
  const auth = useVideoMeetSession(client);
  // The real route redirects signed-in people away from the form; account actions live on the Account screen.
  return <MemoryRouter>{auth.session?.authenticated
    ? <AccountScreen auth={auth} preview={Boolean(client.preview)} />
    : <VideoMeetSignIn auth={auth} preview={Boolean(client.preview)} />}</MemoryRouter>;
}

test("sample meeting is available signed out and Notes is optional after independent sign-in", async () => {
  const client = createSampleVideoMeetAuth();
  render(<Harness client={client} />);
  expect(screen.getByRole("link", { name: "Try a sample meeting without signing in" }).getAttribute("href")).toMatch(/\/room$/);
  const signIn = screen.getByRole("button", { name: "Sign in to VideoMeet" });
  await waitFor(() => expect(signIn.disabled).toBe(false));
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "sample-guest" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "demo-only" } });
  fireEvent.click(signIn);
  expect(await screen.findByRole("heading", { name: "VideoMeet account" })).toBeTruthy();
  expect(screen.getByText(/Connecting Notes is optional/)).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Sign out of VideoMeet" }));
  expect(await screen.findByRole("heading", { name: "Sign in to VideoMeet" })).toBeTruthy();
});

test("bad credentials clear the password and do not deny guest use", async () => {
  render(<Harness client={createSampleVideoMeetAuth()} />);
  const signIn = screen.getByRole("button", { name: "Sign in to VideoMeet" });
  await waitFor(() => expect(signIn.disabled).toBe(false));
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "sample-guest" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "fictional-bad" } });
  fireEvent.click(signIn);
  expect((await screen.findByRole("alert")).textContent).toMatch(/Couldn’t sign in to VideoMeet/);
  expect(screen.getByLabelText("Password").value).toBe("");
  expect(screen.getByRole("link", { name: /without signing in/ })).toBeTruthy();
});

test("adapter uses only injected VideoMeet endpoint and includes cookies", async () => {
  const fetchImpl = jest.fn()
    .mockResolvedValueOnce({ ok: true, json: async () => ({ authenticated: false }) })
    .mockResolvedValueOnce({ ok: true, json: async () => ({ authenticated: true, user: { id: "u1", username: "fictional" } }) })
    .mockResolvedValueOnce({ ok: true, status: 204 });
  const client = createVideoMeetAuth({ apiBase: "https://video.example.invalid/", fetchImpl });
  expect(await client.session()).toEqual({ authenticated: false });
  const creds = { username: "fictional", password: "fictional-secret" };
  expect((await client.login(creds)).user.id).toBe("u1");
  await client.logout();
  expect(fetchImpl.mock.calls.map(([url, opts]) => [url, opts.method, opts.credentials])).toEqual([
    ["https://video.example.invalid/auth/session", "GET", "include"],
    ["https://video.example.invalid/auth/login", "POST", "include"],
    ["https://video.example.invalid/auth/logout", "POST", "include"],
  ]);
  expect(JSON.parse(fetchImpl.mock.calls[1][1].body)).toEqual(creds);
});

test("the real Screening Room route signs up, signs out, then signs in to the new fictional account", async () => {
  const App = (await import("../App")).default;
  render(<MemoryRouter initialEntries={["/screening/sign-in"]}><App sampleOnly /></MemoryRouter>);
  fireEvent.click(screen.getByRole("link", { name: "Create a VideoMeet account" }));
  expect(screen.getByRole("heading", { name: "Create a VideoMeet account" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "sample-northline" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "demo-only-2026" } });
  fireEvent.click(screen.getByRole("button", { name: "Create a VideoMeet account" }));
  // A successful sign-up lands on Home inside the app shell.
  expect(await screen.findByRole("heading", { level: 1, name: /sample-northline/ })).toBeTruthy();
  expect(screen.getByRole("link", { name: "Try the sample meeting" })).toBeTruthy();
  fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
  fireEvent.click(await screen.findByRole("link", { name: "Sign in" }));
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "SAMPLE-NORTHLINE" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "demo-only-2026" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in to VideoMeet" }));
  expect(await screen.findByRole("heading", { level: 1, name: /sample-northline/ })).toBeTruthy();
});

test("a protected route sends signed-out visitors to sign-in and returns them after signing in", async () => {
  const App = (await import("../App")).default;
  render(<MemoryRouter initialEntries={["/screening/meetings"]}><App sampleOnly /></MemoryRouter>);
  expect(await screen.findByRole("heading", { name: "Sign in to VideoMeet" })).toBeTruthy();
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "sample-guest" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "demo-only" } });
  fireEvent.click(screen.getByRole("button", { name: "Sign in to VideoMeet" }));
  expect(await screen.findByRole("heading", { level: 1, name: "Meetings" })).toBeTruthy();
  expect(screen.getAllByText(/Sample data/).length).toBeGreaterThan(0);
});

test("signup adapter handles a session response and gives neutral duplicate feedback", async () => {
  const payload = { authenticated: true, user: { id: "u1", username: "fictional" } };
  const fetchImpl = jest.fn().mockResolvedValueOnce({ ok: true, status: 201, json: async () => payload })
    .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({ arbitraryProviderDetail: "must not surface" }) });
  const client = createVideoMeetAuth({ fetchImpl });
  const creds = { username: "fictional", password: "fictional-2026" };
  expect(await client.signup(creds)).toEqual(payload);
  expect(fetchImpl).toHaveBeenCalledWith("/auth/signup", expect.objectContaining({ method: "POST", credentials: "include", body: JSON.stringify(creds) }));
  await expect(client.signup(creds)).rejects.toEqual(expect.objectContaining({ code: "USERNAME_UNAVAILABLE" }));
});
