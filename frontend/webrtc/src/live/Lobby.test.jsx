import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import LobbyBare from "./Lobby";

const Lobby = props => <MemoryRouter><LobbyBare {...props} /></MemoryRouter>;

function track() { return { stop: jest.fn(), kind: "video", label: "Fictional camera" }; }
function stream(...tracks) { return { getTracks: () => tracks, getAudioTracks: () => tracks.filter(t => t.kind === "audio"), getVideoTracks: () => tracks.filter(t => t.kind === "video") }; }

function withMedia(getUserMedia, run) {
  const prior = Object.getOwnPropertyDescriptor(navigator, "mediaDevices");
  Object.defineProperty(navigator, "mediaDevices", { value: { getUserMedia, enumerateDevices: async () => [], addEventListener() {}, removeEventListener() {} }, configurable: true });
  return Promise.resolve(run()).finally(() => { if (prior) Object.defineProperty(navigator, "mediaDevices", prior); else delete navigator.mediaDevices; });
}

test("the lobby asks for nothing until the person turns the preview on", () => {
  const capture = jest.fn();
  return withMedia(capture, () => {
    render(<Lobby callId="fictional-call-id" captionsAvailable preparing={false} error="" onJoin={() => {}} onCancel={() => {}} />);
    expect(screen.getByRole("heading", { level: 1, name: "Live call" })).toBeVisible();
    expect(screen.getByText("fictional-call-id")).toBeVisible();
    expect(screen.getByRole("button", { name: "Turn on preview" })).toBeVisible();
    expect(capture).not.toHaveBeenCalled();
  });
});

test("a blocked camera explains what to do and still lets the person try again", async () => {
  const capture = jest.fn().mockRejectedValue(Object.assign(new Error("denied"), { name: "NotAllowedError" }));
  await withMedia(capture, async () => {
    render(<Lobby captionsAvailable={false} preparing={false} error="" onJoin={() => {}} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Turn on preview" }));
    expect(await screen.findByText("Camera and microphone are blocked")).toBeVisible();
    expect(screen.getByText(/Allow access for this site/)).toBeVisible();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
  });
});

test("a missing device is reported separately from a blocked one", async () => {
  const capture = jest.fn().mockRejectedValue(Object.assign(new Error("none"), { name: "NotFoundError" }));
  await withMedia(capture, async () => {
    render(<Lobby captionsAvailable={false} preparing={false} error="" onJoin={() => {}} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Turn on preview" }));
    expect(await screen.findByText("No camera or microphone found")).toBeVisible();
  });
});

test("joining releases the preview and passes only the person's own choices on", async () => {
  const cam = track();
  const mic = { stop: jest.fn(), kind: "audio" };
  const capture = jest.fn().mockResolvedValue(stream(cam, mic));
  const onJoin = jest.fn();
  await withMedia(capture, async () => {
    render(<Lobby captionsAvailable preparing={false} error="" onJoin={onJoin} onCancel={() => {}} />);
    fireEvent.click(screen.getByRole("button", { name: "Turn on preview" }));
    const join = await screen.findByRole("button", { name: "Join now" });
    const captions = screen.getByRole("switch", { name: /Live captions/ });
    expect(captions).toHaveAttribute("aria-checked", "false");
    fireEvent.click(captions);
    expect(captions).toHaveAttribute("aria-checked", "true");
    fireEvent.click(join);
    await waitFor(() => expect(onJoin).toHaveBeenCalledTimes(1));
    expect(onJoin).toHaveBeenCalledWith(expect.objectContaining({ micOff: false, camOff: false, captions: true }));
    expect(cam.stop).toHaveBeenCalled();
    expect(mic.stop).toHaveBeenCalled();
  });
});

test("the captions switch is not offered when captions are unavailable", () => {
  return withMedia(jest.fn(), () => {
    render(<Lobby captionsAvailable={false} preparing={false} error="" onJoin={() => {}} onCancel={() => {}} />);
    expect(screen.queryByRole("switch")).not.toBeInTheDocument();
  });
});
