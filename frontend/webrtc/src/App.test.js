import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "./App";

function open(path = "/screening") {
  return render(<MemoryRouter initialEntries={[path]}><App /></MemoryRouter>);
}
const link = name => screen.getByRole("link", { name });
const button = name => screen.getByRole("button", { name });
const heading = name => screen.getByRole("heading", { level: 1, name });

test("walks the six-screen sample without live media or a Notes account", () => {
  open();
  expect(heading("A meeting you can actually use afterward.")).toBeInTheDocument();
  expect(screen.queryByRole("navigation", { name: "Sample screens" })).not.toBeInTheDocument();
  expect(screen.getByText("After Hours: Gallery Opening")).toBeVisible();
  expect(link("Open the sample recap")).toHaveAttribute("href", "/screening/record");
  fireEvent.click(link("Explore the sample"));
  expect(heading("After Hours: Gallery Opening")).toBeInTheDocument();
  expect(screen.getByText("Meeting brief").closest("details")).not.toHaveAttribute("open");
  fireEvent.click(button("Mic off"));
  expect(button("Mic on")).toHaveAttribute("aria-pressed", "true");
  fireEvent.click(link("Join meeting"));
  expect(screen.getByText("Sample connected · Transcript off")).toBeInTheDocument();
  expect(screen.queryByText(/I’ll confirm the print deadline once the printer replies/)).not.toBeInTheDocument();
  fireEvent.click(button("Preview consent request"));
  expect(screen.getByText(/Consent request sent/)).toBeInTheDocument();
  fireEvent.click(link("Leave meeting"));
  expect(heading("The meeting record.")).toBeInTheDocument();
  expect(button("Save to Notes")).toBeDisabled();
  fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "Fictional approved summary." } });
  fireEvent.click(screen.getByRole("checkbox", { name: "Ask Inez to confirm the print deadline" }));
  fireEvent.click(button("Approve recap and tasks"));
  fireEvent.click(link("Save to Notes"));
  expect(heading("Take the recap with you.")).toBeInTheDocument();
  expect(button("Confirm save")).toBeDisabled();
  fireEvent.click(button("Connect Notes"));
  fireEvent.click(button("Confirm save"));
  expect(screen.getByText("Saved one sample note.")).toBeVisible();
  expect(screen.queryByRole("button", { name: "Confirm save" })).not.toBeInTheDocument();
  fireEvent.click(link("Open saved sample note"));
  expect(within(screen.getByRole("article")).getByText("Fictional approved summary.")).toBeVisible();
  expect(within(screen.getByRole("article")).getByText("Send the entrance sign proof to Inez")).toBeVisible();
  expect(within(screen.getByRole("article")).queryByText("Ask Inez to confirm the print deadline")).not.toBeInTheDocument();
});

test("notes cannot save a draft after changes revoke approval", () => {
  open("/screening/record");
  fireEvent.click(button("Approve recap and tasks"));
  fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "Edited after approval." } });
  expect(button("Save to Notes")).toBeDisabled();
  expect(screen.queryByRole("link", { name: "Save to Notes" })).not.toBeInTheDocument();
});

test("sample transcript returns to off when revisiting a call", () => {
  open("/screening/call");
  fireEvent.click(button("Preview consent request"));
  fireEvent.click(link("Leave meeting"));
  fireEvent.click(link("Exit sample"));
  fireEvent.click(link("Explore the sample"));
  fireEvent.click(link("Join meeting"));
  expect(screen.getByText("Sample connected · Transcript off")).toBeVisible();
});

test("meeting brief and its source expand separately and reset when revisiting the room", () => {
  open("/screening/room");
  const brief = screen.getByText("Meeting brief");
  const citation = screen.getByText("Gallery walkthrough · 08:42");
  expect(brief.closest("details")).not.toHaveAttribute("open");
  expect(citation.closest("details")).not.toHaveAttribute("open");
  fireEvent.click(brief);
  expect(brief.closest("details")).toHaveAttribute("open");
  expect(citation.closest("details")).not.toHaveAttribute("open");
  fireEvent.click(citation);
  expect(citation.closest("details")).toHaveAttribute("open");
  expect(screen.getByText(/Inez Costa · 12 December/)).toBeVisible();
  fireEvent.click(link("Join meeting"));
  fireEvent.click(link("Exit sample"));
  fireEvent.click(link("Explore the sample"));
  expect(screen.getByText("Meeting brief").closest("details")).not.toHaveAttribute("open");
});

test("Notes connection offers one return path and cannot overwrite a saved recap", () => {
  open("/screening/notes");
  expect(link("Back to recap")).toBeVisible();
  expect(screen.getAllByRole("link", { name: "Back to recap" })).toHaveLength(1);
  fireEvent.click(button("Connect Notes"));
  expect(screen.queryByRole("button", { name: "Confirm save" })).not.toBeInTheDocument();
  fireEvent.click(link("Back to recap"));
  fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "Original approved recap." } });
  fireEvent.click(button("Approve recap and tasks"));
  fireEvent.click(link("Save to Notes"));
  fireEvent.click(button("Confirm save"));
  fireEvent.click(link("Back to recap"));
  fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "Different approved recap." } });
  fireEvent.click(button("Approve recap and tasks"));
  fireEvent.click(link("Save to Notes"));
  expect(screen.queryByRole("button", { name: "Confirm save" })).not.toBeInTheDocument();
  fireEvent.click(link("Open saved sample note"));
  expect(within(screen.getByRole("article")).getByText("Original approved recap.")).toBeVisible();
});


test("the real account workspace is empty and clearly separate from the sample", () => {
  const session = { authenticated: true, user: { id: "fixture", username: "fictional-tester" } };
  render(<MemoryRouter initialEntries={["/screening/sign-in"]}><App productMode authClient={{ initialSession: session }} /></MemoryRouter>);
  fireEvent.click(link("Open my workspace"));
  expect(heading("My workspace")).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Sample screens" })).not.toBeInTheDocument();
  expect(screen.getByText("fictional-tester")).toBeVisible();
  expect(screen.getByText("No meetings yet.")).toBeVisible();
  expect(screen.getByText("No follow-ups yet.")).toBeVisible();
  expect(screen.getByText(/Live calls aren’t enabled/)).toBeVisible();
  expect(screen.queryByRole("link", { name: "Join a live call" })).not.toBeInTheDocument();
  expect(screen.queryByText("Today at Lantern Gallery")).not.toBeInTheDocument();
  fireEvent.click(link("Explore the fictional sample"));
  expect(heading("Today at Lantern Gallery")).toBeVisible();
  expect(screen.queryByRole("navigation", { name: "Sample screens" })).not.toBeInTheDocument();
  expect(link("Open meeting room")).toBeVisible();
  expect(link("Exit sample")).toBeVisible();
});

test("a signed-out session cannot enter the account workspace", () => {
  render(<MemoryRouter initialEntries={["/screening/my-workspace"]}><App productMode authClient={{ initialSession: { authenticated: false } }} /></MemoryRouter>);
  expect(heading("Sign in to VideoMeet")).toBeVisible();
  expect(screen.queryByText("No meetings yet.")).not.toBeInTheDocument();
});


test("the production landing links to genuine account routes and does not present placeholder call controls", () => {
  render(<MemoryRouter initialEntries={["/screening"]}><App productMode signupEnabled authClient={{ initialSession: { authenticated: false } }} /></MemoryRouter>);
  const account = within(screen.getByRole("navigation", { name: "VideoMeet account" }));
  expect(account.getByRole("link", { name: "Create account" })).toHaveAttribute("href", "/screening/sign-up");
  expect(account.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/screening/sign-in");
  expect(screen.getByText(/live calling isn’t available/i)).toBeVisible();
  expect(screen.queryByRole("link", { name: /start a (room|call)|join a live call/i })).not.toBeInTheDocument();
  expect(screen.getByRole("link", { name: "Explore the sample" })).toHaveAttribute("href", "/screening/room");
});


test("opens and closes the cited transcript in place; recap remains a separate link", () => {
  open("/");
  const timestamp = button("Check the sample transcript at 18:27");
  const content = document.getElementById(timestamp.getAttribute("aria-controls"));
  expect(timestamp).toHaveAttribute("aria-expanded", "false");
  expect(content).not.toBeVisible();
  timestamp.focus();
  fireEvent.click(timestamp);
  expect(timestamp).toHaveFocus();
  expect(timestamp).toHaveAttribute("aria-expanded", "true");
  expect(within(content).getByText(/QR code by the entrance.*print deadline/)).toBeVisible();
  expect(within(content).getByText("Inez Costa · Transcript excerpt")).toBeVisible();
  expect(heading("A meeting you can actually use afterward.")).toBeVisible();
  fireEvent.click(timestamp);
  expect(content).not.toBeVisible();
  fireEvent.click(link("Open the sample recap"));
  expect(heading("The meeting record.")).toBeVisible();
});

test("only demonstrates the citation once it is visible, respects reduced motion, and stops on user interaction", () => {
  jest.useFakeTimers();
  const originalObserver = window.IntersectionObserver;
  const originalMatch = window.matchMedia;
  let visibilityChanged, reduced = true;
  const observe = jest.fn();
  window.matchMedia = () => ({ matches: reduced });
  window.IntersectionObserver = class {
    constructor(callback) { visibilityChanged = callback; }
    observe = observe;
    disconnect() {}
  };
  try {
    open("/").unmount();
    expect(observe).not.toHaveBeenCalled();
    reduced = false;
    const manual = open("/");
    const name = "Check the sample transcript at 18:27";
    act(() => {
      visibilityChanged([{ isIntersecting: false, intersectionRatio: 0 }]);
      jest.advanceTimersByTime(2000);
    });
    expect(button(name)).toHaveAttribute("aria-expanded", "false");
    act(() => {
      visibilityChanged([{ isIntersecting: true, intersectionRatio: 1 }]);
      jest.advanceTimersByTime(650);
    });
    expect(manual.container.querySelector(".or-landing-demo-pointer")).toHaveAttribute("aria-hidden", "true");
    fireEvent.pointerDown(button(name));
    act(() => jest.advanceTimersByTime(2000));
    expect(button(name)).toHaveAttribute("aria-expanded", "false");
    expect(manual.container.querySelector(".or-landing-demo-pointer")).toBeNull();
    manual.unmount();

    const auto = open("/");
    act(() => {
      visibilityChanged([{ isIntersecting: true, intersectionRatio: 1 }]);
      jest.advanceTimersByTime(1700);
    });
    expect(button(name)).toHaveAttribute("aria-expanded", "true");
    expect(button(name)).not.toHaveFocus();
    expect(auto.container.querySelector(".or-landing-demo-pointer")).toBeNull();
    auto.unmount();
    observe.mockClear();
    open("/");
    expect(observe).not.toHaveBeenCalled();
  } finally {
    window.IntersectionObserver = originalObserver;
    window.matchMedia = originalMatch;
    jest.useRealTimers();
  }
});
