export const base = "/screening";
export const screens = [
  { key: "", label: "Landing" }, { key: "/workspace", label: "Dashboard" },
  { key: "/room", label: "Pre-meeting" }, { key: "/call", label: "In meeting" },
  { key: "/record", label: "Post-meeting" }, { key: "/notes", label: "Notes connection" },
];
export const source = {
  meetingId: "fictional-northline-previous", segmentId: "image-522",
  timestamp: "08:42", meeting: "Northline kickoff", speaker: "Maya Rao",
  text: "The layout is approved. We still need to pick the image.",
};
export const recordSource = { meetingId: "fictional-northline-review", segmentId: "delivery-1107", timestamp: "18:27", speaker: "Maya Rao", text: "I can confirm Friday once I check with the team." };
export const decisions = [
  { id: "opening", text: "Share the courtyard photo with Maya", owner: "Maya Rao" },
  { id: "review", text: "Ask Maya to confirm Friday delivery", owner: "Leo Park" },
];
export const defaultRecap = "Use the courtyard photo on the homepage. Ask Maya whether Friday works for delivery.";
export const sampleNotePath = base + "/notes/sample";
