import { act, renderHook, waitFor } from "@testing-library/react";
import { PEER_WITHDREW, usePublicMeetingCaptions } from "./usePublicMeetingCaptions";

const ROOM = "11111111-1111-4111-8111-111111111111";
const scope = (over = {}) => ({ roomId: ROOM, expiresAt: Date.now() + 600000, consentVersion: 1, optedIn: true, bothOptedIn: true, ...over });
const slow = { timeout: 4000 }; // the hook polls every 1.2 s

// `reads` are served in order by the poll; the last one repeats.
function setup(reads) {
  const queue = [...reads];
  const client = {
    read: jest.fn(async () => (queue.length > 1 ? queue.shift() : queue[0])),
    consent: jest.fn(async (before, optedIn) => scope({ consentVersion: before.consentVersion + 1, optedIn, bothOptedIn: false })),
  };
  const runtime = { client, createCapture: () => ({ start: async () => true, cancel() {} }) };
  return { client, ...renderHook(() => usePublicMeetingCaptions(runtime, { connected: true, callId: "call-1", track: null, muted: true })) };
}

test("the other person withdrawing is announced, and agreeing again clears it", async () => {
  const { result } = setup([scope(), scope({ consentVersion: 2, optedIn: false, bothOptedIn: false }), scope({ consentVersion: 3 })]);
  await waitFor(() => expect(result.current?.eligible).toBe(true));
  expect(result.current.notice).toBe("");
  await waitFor(() => expect(result.current.notice).toBe(PEER_WITHDREW), slow);
  expect(result.current.eligible).toBe(false);
  expect(PEER_WITHDREW).toMatch(/turned captions off.*until you both agree again/);
  await waitFor(() => expect(result.current.notice).toBe(""), slow);
  expect(result.current.eligible).toBe(true);
});

test("withdrawing your own captions never tells you the other person did", async () => {
  const { result } = setup([scope()]);
  await waitFor(() => expect(result.current?.eligible).toBe(true));
  await act(async () => { await result.current.consent(false); });
  expect(result.current.scope.optedIn).toBe(false);
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 1500)); }); // let a poll run
  expect(result.current.notice).toBe("");
});

test("nothing is announced while the other person has not yet agreed", async () => {
  const { result } = setup([scope({ bothOptedIn: false })]);
  await waitFor(() => expect(result.current?.scope).toBeTruthy());
  await act(async () => { await new Promise(resolve => setTimeout(resolve, 1500)); });
  expect(result.current.notice).toBe("");
});
