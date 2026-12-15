import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App.jsx";
import { loadVideoMeetConfig } from "./product-config.js";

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
  expect(screen.getByRole("heading", { name: "The call is only half the work." })).toBeVisible();
  expect(screen.queryByRole("link", { name: "Join a live call" })).not.toBeInTheDocument();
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
  render(<MemoryRouter initialEntries={["/"]}><App {...props} /></MemoryRouter>);
  fireEvent.click(screen.getByRole("link", { name: "Join a live call" }));
  expect(await screen.findByRole("heading", { name: "Sign in to join a live call" })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Start camera and microphone" })).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link", { name: "Sign in to VideoMeet" }));
  fireEvent.click(screen.getByRole("link", { name: "Create a VideoMeet account" }));
  fireEvent.change(screen.getByLabelText("Username"), { target: { value: "example-user" } });
  fireEvent.change(screen.getByLabelText("Password"), { target: { value: "fictional-2026" } });
  fireEvent.click(screen.getByRole("button", { name: "Create a VideoMeet account" }));
  expect(await screen.findByRole("heading", { name: "VideoMeet account" })).toBeVisible();
  fireEvent.click(screen.getByRole("link", { name: "Join a live call" }));
  expect(await screen.findByRole("button", { name: "Start camera and microphone" })).toBeVisible();
  expect(fetchImpl.mock.calls.map(([path]) => path)).toEqual(["/videomeet/config", "/auth/session", "/auth/signup"]);
});

test("product Notes view cannot simulate a successful write", () => {
  render(<MemoryRouter initialEntries={["/screening/notes"]}><App productMode /></MemoryRouter>);
  expect(screen.getByText(/Saving to Notes isn’t available/)).toBeVisible();
  expect(screen.queryByRole("button", { name: /Connect Notes|Confirm save/ })).not.toBeInTheDocument();
});
