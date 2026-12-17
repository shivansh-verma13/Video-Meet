export const base = "/screening";
export const sampleMeeting = {
  title: "After Hours: Gallery Opening",
  venue: "Lantern Gallery",
  speaker: "Inez Costa",
  decision: "Put the audio-guide QR code by the entrance.",
  openItem: "The print deadline is still open.",
  brief: "Choose where to put the audio-guide QR code and check when the printer needs the final file.",
};
export const source = {
  meetingId: "fictional-after-hours-walkthrough", segmentId: "audio-guide-522",
  timestamp: "08:42", meeting: "Gallery walkthrough", speaker: sampleMeeting.speaker,
  text: "Visitors miss the audio guide once they’re inside. Let’s make it easy to spot as they arrive.",
};
export const recordSource = {
  meetingId: "fictional-after-hours-opening", segmentId: "print-deadline-1107",
  timestamp: "18:27", speaker: sampleMeeting.speaker,
  text: "Let’s put the audio-guide QR code by the entrance. I’ll confirm the print deadline once the printer replies.",
};
export const decisions = [
  { id: "opening", text: "Send the entrance sign proof to Inez", owner: "You" },
  { id: "review", text: "Ask Inez to confirm the print deadline", owner: "Inez Costa" },
];
export const defaultRecap = sampleMeeting.decision + " Ask Inez to confirm the print deadline.";
export const sampleNotePath = base + "/notes/sample";
