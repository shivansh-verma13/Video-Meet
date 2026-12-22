import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App";
import { createRecapClient } from "./recap-client.mjs";

const authClient = { initialSession: { authenticated: true, user: { id: "fixture-account", username: "fixture" } } };
const meeting = { roomId: "room-1", epoch: "epoch-1", callAt: Date.UTC(2026, 11, 22, 12), lineCount: 2, state: "draft", followUps: [] };
const approved = { ...meeting, roomId: "room-2", state: "approved", followUps: [{ id: "i1", text: "I’ll send the signed copy." }] };
const open = (path, list) => render(<MemoryRouter initialEntries={["/screening/" + path]}>
  <App productMode authClient={authClient} liveCallConfig={{ signalingUrl: null, recapClient: { list } }} /></MemoryRouter>);

test("Home lists saved meetings, what needs approval and follow-ups from approved recaps", async () => {
  open("home", jest.fn(async () => [meeting, approved]));
  expect((await screen.findAllByRole("link", { name: "Review recap" }))[0]).toHaveAttribute("href", "/screening/recap/room-1?epoch=epoch-1");
  expect(screen.getAllByRole("link", { name: "Open recap" })).toHaveLength(2);
  expect(screen.getByText("I’ll send the signed copy.")).toBeVisible();
  expect(screen.getByText("2 items need your attention.")).toBeVisible();
  expect(screen.queryByText("No meetings yet")).not.toBeInTheDocument();
  expect(screen.queryByText(/Sample data/)).not.toBeInTheDocument();
});

test("Meetings and Follow-ups show the saved records", async () => {
  const { unmount } = open("meetings", jest.fn(async () => [meeting]));
  expect(await screen.findByText("Needs approval", { selector: ".ad-pill" })).toBeVisible();
  expect(screen.getByText("2 kept lines")).toBeVisible();
  unmount();
  open("follow-ups", jest.fn(async () => [meeting, approved]));
  expect(await screen.findByText("I’ll send the signed copy.")).toBeVisible();
  expect(screen.getAllByRole("listitem").filter(x => x.className === "ad-row")).toHaveLength(1);
});

test("a failed list is reported as a failure, never as empty", async () => {
  open("home", jest.fn(async () => { throw new Error("x"); }));
  expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t load your meetings");
  expect(screen.queryByText("No meetings yet")).not.toBeInTheDocument();
  expect(screen.queryByText("All clear")).not.toBeInTheDocument();
});

test("the client reads GET /meeting-ai/recaps and drops entries it cannot show", async () => {
  const fetcher = jest.fn(async () => ({ ok: true, json: async () => ({ meetings: [approved, { roomId: "bad" }] }) }));
  expect(await createRecapClient(fetcher).list()).toEqual([approved]);
  expect(fetcher.mock.calls[0][0]).toBe("/meeting-ai/recaps");
});

test.each([
  [{ signalingUrl: "http://127.0.0.1:5917" }, "Password reset isn’t available in this release."],
  [{ signalingUrl: null }, "Live calls and password reset aren’t available in this release."],
])("the sign-up notice follows what this deployment can do (%j)", async (liveCallConfig, notice) => {
  const signedOut = { initialSession: { authenticated: false }, session: async () => ({ authenticated: false }) };
  render(<MemoryRouter initialEntries={["/screening/sign-up"]}><App productMode signupEnabled authClient={signedOut} liveCallConfig={liveCallConfig} /></MemoryRouter>);
  expect(await screen.findByRole("complementary", { name: "About this account pilot" })).toHaveTextContent("Signups are capped. " + notice);
});
