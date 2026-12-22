import { useCallback, useRef, useState } from "react";
import { ROOM_EVENTS, loadResume, readClosedEvent, readJoinAck, readPeerEvent, saveResume } from "./call-rooms-client.js";

const IDLE = { status: "idle", role: null, peerName: "", peerPresent: false, expiresAt: null };

// Presence for a call link. Everything here comes from the server: the joinroom acknowledgement and
// roompeer / roomclosed events. The UI never guesses that someone is present.
// Returns { room, join(socket), listen(socket), reset() }. `listen` is attached once per socket and `join`
// is called on every (re)connect.
export function useRoomPresence(callId) {
  const [room, setRoom] = useState(callId ? { ...IDLE, status: "joining" } : IDLE);
  const latest = useRef(room);
  const apply = useCallback(patch => {
    latest.current = { ...latest.current, ...(typeof patch === "function" ? patch(latest.current) : patch) };
    setRoom(latest.current);
  }, []);

  const join = useCallback(socket => {
    if (!callId || !socket) return;
    apply({ status: "joining" });
    socket.emit(ROOM_EVENTS.join, { callId, resume: loadResume(callId) }, ack => {
      if (socket.connected === false) return;
      if (ack?.ok === true) saveResume(callId, ack.resume);
      apply(readJoinAck(ack));
    });
  }, [callId, apply]);

  const listen = useCallback(socket => {
    if (!callId || !socket) return;
    socket.on(ROOM_EVENTS.peer, event => {
      if (event?.callId !== undefined && event.callId !== callId) return;
      const peer = readPeerEvent(event);
      apply(current => {
        if (["unavailable", "busy", "closed", "expired", "replaced"].includes(current.status)) return {};
        return peer.present
          ? { status: "here", peerPresent: true, peerName: peer.name || current.peerName }
          : { status: current.peerPresent || current.status === "here" ? "left" : "waiting", peerPresent: false, peerName: peer.name || current.peerName };
      });
    });
    socket.on(ROOM_EVENTS.closed, event => {
      if (event?.callId !== undefined && event.callId !== callId) return;
      const { reason } = readClosedEvent(event);
      apply({ status: reason, peerPresent: false });
    });
  }, [callId, apply]);

  return { room, join, listen };
}
