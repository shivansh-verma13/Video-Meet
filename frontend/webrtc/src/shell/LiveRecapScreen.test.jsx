import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LiveRecapScreen from "./LiveRecapScreen";
import { createRecapClient, readRecapView } from "./recap-client.mjs";

const view = (over = {}) => ({
  roomId: "room-1", epoch: "epoch-1", revision: 2, version: 1, state: "draft", generator: "extractive-v1", expiresAt: Date.now() + 3_600_000,
  summary: "2 confirmed lines from your call.",
  items: [{ id: "i1", text: "I will send the signed copy on Friday", selected: true, sourceSegmentIds: ["s1"] }],
  sources: [{ segmentId: "s1", speaker: "you", time: "0:42", text: "Okay, I will send the signed copy on Friday afternoon." }],
  ...over,
});
const show = client => render(<MemoryRouter><LiveRecapScreen client={client} roomId="room-1" epoch="epoch-1" /></MemoryRouter>);

test("it is a private draft with the cited line, highlighted, and is never called AI", async () => {
  const client = { read: jest.fn().mockResolvedValue(view()) };
  show(client);
  expect(await screen.findByText(/Private draft built from confirmed lines/)).toBeVisible();
  expect(screen.getByRole("heading", { level: 1, name: "Draft recap" })).toBeVisible();
  expect(document.body.textContent).not.toMatch(/\bAI\b/);
  expect(client.read).toHaveBeenCalledWith("room-1", "epoch-1", expect.any(AbortSignal));
  // The first cited point is open by default; the highlight is the point's own wording inside the confirmed line.
  expect(screen.getByText("0:42")).toBeVisible();
  expect(screen.getByText("I will send the signed copy on Friday", { selector: "mark" })).toBeVisible();
  const toggle = screen.getByRole("button", { name: "Where this was said" });
  expect(toggle).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(toggle);
  expect(screen.queryByText("0:42")).not.toBeInTheDocument();
});

test("the call date comes from the timestamp in the reader's local time, not from the summary text", async () => {
  const callAt = new Date(2026, 11, 22, 1, 30).getTime(); // 01:30 local on 22 December, whatever the timezone
  const client = { read: jest.fn().mockResolvedValue(view({ callAt })) };
  show(client);
  const day = await screen.findByText(new Date(callAt).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }), { selector: "time" });
  expect(day).toHaveTextContent(/22/);
  expect(day).toHaveAttribute("datetime", new Date(callAt).toISOString());
  expect(screen.getByLabelText("Summary text").value).not.toMatch(/\d{4}-\d{2}-\d{2}/);
});

test("without a call timestamp no date is shown", async () => {
  show({ read: jest.fn().mockResolvedValue(view()) });
  await screen.findByText(/Private draft built/);
  expect(screen.queryByText(/Your call on/)).not.toBeInTheDocument();
});

test("approval needs an explicit confirmation, and editing withdraws it", async () => {
  const approved = view({ version: 2, state: "approved" });
  const client = { read: jest.fn().mockResolvedValue(view()), approve: jest.fn().mockResolvedValue(approved), edit: jest.fn().mockResolvedValue(view({ version: 3, summary: "Reworded.", state: "draft" })) };
  show(client);
  const approve = await screen.findByRole("button", { name: "Approve recap" });
  expect(approve).toBeDisabled();
  const confirm = screen.getByLabelText("I’ve read this draft and it’s correct");
  fireEvent.click(confirm);
  expect(approve).toBeEnabled();
  fireEvent.change(screen.getByLabelText("Summary text"), { target: { value: "Reworded." } });
  expect(confirm).not.toBeChecked();
  expect(approve).toBeDisabled();
  expect(screen.getByText(/unsaved changes/)).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  await waitFor(() => expect(client.edit).toHaveBeenCalledWith(expect.objectContaining({ version: 1 }), expect.objectContaining({ summary: "Reworded." }), expect.any(AbortSignal)));
  await screen.findByText(/Draft saved/);
  expect(approve).toBeDisabled();
  fireEvent.click(screen.getByLabelText("I’ve read this draft and it’s correct"));
  fireEvent.click(approve);
  await waitFor(() => expect(client.approve).toHaveBeenCalledTimes(1));
  expect(await screen.findByRole("button", { name: "Recap approved" })).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Summary text"), { target: { value: "Changed after approval." } });
  expect(screen.queryByRole("button", { name: "Recap approved" })).not.toBeInTheDocument();
  expect(screen.getByRole("button", { name: "Approve recap" })).toBeDisabled();
});

test.each([
  ["removed or expired lines", { code: "not_found" }, "This recap isn’t available"],
  ["a network failure", { code: "failed" }, "Couldn’t load the recap"],
])("%s is reported honestly", async (_label, error, title) => {
  show({ read: jest.fn().mockRejectedValue(Object.assign(new Error("x"), error)) });
  expect(await screen.findByRole("heading", { name: title })).toBeVisible();
  expect(screen.queryByRole("button", { name: "Approve recap" })).not.toBeInTheDocument();
});

test("a draft past its expiry, and one with no lines, cannot be approved", async () => {
  const { unmount } = show({ read: jest.fn().mockResolvedValue(view({ expiresAt: Date.now() - 1 })) });
  expect(await screen.findByRole("heading", { name: "This recap has expired" })).toBeVisible();
  unmount();
  show({ read: jest.fn().mockResolvedValue(view({ items: [], sources: [] })) });
  expect(await screen.findByRole("heading", { name: "Nothing to recap" })).toBeVisible();
});

test("a version conflict tells the person to reopen the draft", async () => {
  const client = { read: jest.fn().mockResolvedValue(view()), edit: jest.fn().mockRejectedValue(Object.assign(new Error("x"), { code: "conflict" })) };
  show(client);
  fireEvent.change(await screen.findByLabelText("Summary text"), { target: { value: "Mine." } });
  fireEvent.click(screen.getByRole("button", { name: "Save changes" }));
  expect(await screen.findByRole("heading", { name: "This draft changed elsewhere" })).toBeVisible();
});

test("the client adapter sends the documented requests and maps statuses", async () => {
  const fetcher = jest.fn()
    .mockResolvedValueOnce({ ok: true, status: 200, json: async () => view() })
    .mockResolvedValueOnce({ ok: false, status: 409, json: async () => ({}) })
    .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) });
  const client = createRecapClient(fetcher);
  const current = await client.read("room-1", "epoch-1");
  expect(fetcher.mock.calls[0][0]).toBe("/meeting-ai/recap?roomId=room-1&epoch=epoch-1");
  await expect(client.edit(current, { summary: "x", items: current.items })).rejects.toMatchObject({ code: "conflict" });
  expect(JSON.parse(fetcher.mock.calls[1][1].body)).toEqual({ roomId: "room-1", epoch: "epoch-1", version: 1, summary: "x", items: [{ id: "i1", text: current.items[0].text, selected: true }] });
  await expect(client.approve(current)).rejects.toMatchObject({ code: "not_found" });
  expect(readRecapView({ roomId: "r" })).toBeNull();
});
