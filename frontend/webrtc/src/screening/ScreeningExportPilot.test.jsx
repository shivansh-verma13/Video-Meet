import {act,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {MemoryRouter, Route, Routes} from "react-router-dom";
import ScreeningRoom from "./ScreeningRoom";
import { createVideoMeetExportClient } from "../meeting-note/videoMeetExportClient";
const guest={authenticated:false};
const signedIn={authenticated:true,user:{id:"video-fixture",username:"fixture"}};
function renderAt(path,session){
  const client={initialSession:session,session:async()=>session};
  const open=jest.fn(()=>null);
  const createRequest=jest.fn();
  render(<MemoryRouter initialEntries={[path]}><Routes><Route path="/screening/*" element={<ScreeningRoom authClient={client} exportClient={{
    windowRef:{open},notesOrigin:"https://notes.example.test",createRequest
  }} />} /></Routes></MemoryRouter>);
  return {open,createRequest};
}
test("a signed-out VideoMeet user can use the workspace without visiting Notes",()=>{
  const env=renderAt("/screening/notes",guest);
  expect(screen.getByRole("link",{name:"Sign in to VideoMeet"})).toBeVisible();
  expect(screen.queryByRole("button",{name:"Open Notes to review"})).not.toBeInTheDocument();
  fireEvent.click(screen.getByRole("link",{name:"Exit sample"}));
  fireEvent.click(screen.getByRole("link",{name:"Explore the sample"}));
  expect(screen.getByRole("heading",{name:"After Hours: Gallery Opening"})).toBeVisible();
  expect(env.open).not.toHaveBeenCalled();
  expect(env.createRequest).not.toHaveBeenCalled();
});
test("only a deliberate export opens Notes; blocking the popup leaves the recap available",async()=>{
  const env=renderAt("/screening/record",signedIn);
  fireEvent.click(screen.getByRole("button",{name:"Approve recap and tasks"}));
  fireEvent.click(screen.getByRole("link",{name:"Save to Notes"}));
  expect(env.open).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button",{name:"Open Notes to review"}));
  expect(await screen.findByText(/browser blocked the Notes window/)).toBeVisible();
  expect(env.open).toHaveBeenCalledWith("https://notes.example.test/export/meeting","_blank",expect.any(String));
  expect(env.createRequest).not.toHaveBeenCalled();
  expect(screen.getByRole("link",{name:"Back to recap"})).toBeVisible();
});

test("explicit export registers only the approved recap and selected tasks, then retries its same proposal", async () => {
  const origin = "https://notes.example.test";
  let receive;
  const popup = { closed: false, postMessage: jest.fn() };
  const windowRef = {
    open: jest.fn(() => popup),
    addEventListener: (_, listener) => { receive = listener; },
    removeEventListener: () => {},
  };
  const approveRecap = jest.fn(async () => ({ proposalId: "server-recap-1" }));
  const createRequest = jest.fn(async () => ({ proof: "a".repeat(40), consentUrl: origin + "/export/meeting", expiresAt: Date.now() + 30000 }));
  const client = { initialSession: signedIn, session: async () => signedIn };
  render(<MemoryRouter initialEntries={["/screening/record"]}><Routes><Route path="/screening/*" element={<ScreeningRoom authClient={client} exportClient={{
    windowRef, notesOrigin: origin, approveRecap, createRequest,
  }} />} /></Routes></MemoryRouter>);
  fireEvent.change(screen.getByLabelText("Decision"), { target: { value: "Edited fictional decision" } });
  fireEvent.click(screen.getByLabelText("Ask Inez to confirm the print deadline"));
  fireEvent.click(screen.getByRole("button", { name: "Approve recap and tasks" }));
  fireEvent.click(screen.getByRole("link", { name: "Save to Notes" }));
  expect(screen.getByText("Edited fictional decision")).toBeVisible();
  expect(screen.getByText("Send the entrance sign proof to Inez")).toBeVisible();
  expect(screen.queryByText("Ask Inez to confirm the print deadline")).not.toBeInTheDocument();
  expect(approveRecap).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Open Notes to review" }));
  await waitFor(() => expect(createRequest).toHaveBeenCalledTimes(1));
  expect(approveRecap).toHaveBeenCalledWith({
    title: "After Hours: Gallery Opening",
    body: "Edited fictional decision\n\nSelected follow-ups:\n• Send the entrance sign proof to Inez",
    sources: [{ meetingId: "fictional-after-hours-opening", segmentId: "print-deadline-1107" }],
    tasks: ["Send the entrance sign proof to Inez"],
  }, expect.any(AbortSignal));
  expect(createRequest).toHaveBeenCalledWith({ proposalId: "server-recap-1", signal: expect.any(AbortSignal) });
  await act(async () => { receive({ origin, source: popup, data: { type: "notes-export:ready" } }); });
  expect(popup.postMessage).toHaveBeenCalledWith({ type: "notes-export:request", proof: "a".repeat(40) }, origin);
  await act(async () => { receive({ origin, source: popup, data: { type: "notes-export:result", outcome: "declined" } }); });
  expect(screen.getByText("Not saved. Your recap is still here.")).toBeVisible();
  fireEvent.click(screen.getByRole("button", { name: "Open Notes to review" }));
  await waitFor(() => expect(createRequest).toHaveBeenCalledTimes(2));
  expect(approveRecap).toHaveBeenCalledTimes(1);
  expect(createRequest.mock.calls[1][0].proposalId).toBe("server-recap-1");
});

test("same-origin approve and prepare use VideoMeet cookies, not Notes credentials", async () => {
  const fetchImpl = jest.fn().mockResolvedValueOnce({ status: 201, json: async () => ({ proposalId: "server-recap-1" }) })
    .mockResolvedValueOnce({ status: 200, json: async () => ({ proof: "fixture" }) });
  const client = createVideoMeetExportClient({ notesOrigin: "https://notes.example.test", fetchImpl });
  const payload = { title: "Fictional", body: "Approved fictional text", sources: [], tasks: [] };
  await client.approveRecap(payload);
  await client.createRequest({ proposalId: "server-recap-1" });
  expect(fetchImpl.mock.calls).toEqual([
    ["/auth/meeting-note-export/approve", expect.objectContaining({ credentials: "same-origin", method: "POST", body: JSON.stringify(payload), headers: expect.objectContaining({ "X-VideoMeet-Request": "1" }) })],
    ["/auth/meeting-note-export/prepare", expect.objectContaining({ credentials: "same-origin", method: "POST", body: JSON.stringify({ proposalId: "server-recap-1" }) })],
  ]);
});
