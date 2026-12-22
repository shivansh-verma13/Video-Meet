import { base, decisions, sampleMeeting, source } from "../screening/fixtures.js";

// There is no meetings or follow-ups API yet. Signed-in users on a real deployment see
// honest empty states. The fictional preview account (client.preview) sees this
// fixture data, always labelled "Sample data" in the UI.
export const sampleMeetings = [
  {
    id: "sample-opening", title: sampleMeeting.title, meta: "Sample · 2:00 PM IST, 30 minutes",
    state: "needs-approval", tone: "warn", status: "Recap needs approval", action: { to: base + "/record", label: "Review recap" },
  },
  {
    id: "sample-walkthrough", title: source.meeting, meta: "Sample · 12 December",
    state: "no-recap", status: "Sample transcript only", action: { to: base + "/room", label: "Open" },
  },
];

export const sampleFollowUps = decisions.map(item => ({
  id: item.id, title: item.text, meta: "Owner: " + item.owner + " · from " + sampleMeeting.title,
  status: "Not approved", tone: "warn", action: { to: base + "/record", label: "Review recap" },
}));

export function meetingsFor(preview) {
  return preview ? { meetings: sampleMeetings, followUps: sampleFollowUps, sample: true } : { meetings: [], followUps: [], sample: false };
}
