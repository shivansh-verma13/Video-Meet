import { createContext, useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { io } from "socket.io-client";
// The browser build includes the stream shims needed during peer shutdown.
import Peer from "simple-peer/simplepeer.min.js";

export const SocketContext = createContext(null);

export const SocketProvider = ({ children }) => {
  const [stream, setStream] = useState(null);
  const [me, setMe] = useState("");
  const [call, setCall] = useState({});
  const [callAccepted, setCallAccepted] = useState(false);
  const [callEnded, setCallEnded] = useState(false);
  const [name, setName] = useState("");
  const [remoteStream, setRemoteStream] = useState(null);

  const myVideo = useRef(null);
  const userVideo = useRef(null);
  const socketRef = useRef(null);
  const current = useRef(null);

  const finish = useCallback((notify = false) => {
    const active = current.current;
    current.current = null;
    if (notify && active) {
      // A connected regular emit is ordered after the outgoing offer, unlike
      // volatile delivery, which can be dropped while transport is busy.
      if (socketRef.current?.connected) {
        socketRef.current.emit("endcall", { callId: active.callId });
      }
    }
    active?.peer?.destroy();
    setCall({});
    setRemoteStream(null);
    setCallAccepted(false);
    setCallEnded(Boolean(active));
  }, []);

  useEffect(() => {
    let disposed = false;
    let localStream;
    const socket = io(process.env.REACT_APP_SIGNALING_URL || "https://videomeetbackend.onrender.com", {
      autoConnect: false,
    });
    socketRef.current = socket;
    socket.on("connect", () => setMe(socket.id));
    socket.on("disconnect", () => {
      setMe("");
      finish();
    });
    socket.on("calluser", ({ callId, signal, from, name: callerName }) => {
      if (current.current) {
        socket.emit("endcall", { callId });
        return;
      }
      current.current = { callId, signal, from };
      setCallEnded(false);
      setCall({ isReceivedCall: true, from, signal, name: callerName });
    });
    socket.on("callaccepted", ({ callId, signal }) => {
      const active = current.current;
      if (active?.callId !== callId || !active?.peer) return;
      try {
        active.peer.signal(signal);
        setCallAccepted(true);
      } catch {
        finish(true);
      }
    });
    socket.on("callended", ({ callId }) => {
      if (current.current?.callId === callId) finish();
    });
    socket.connect();
    navigator.mediaDevices?.getUserMedia({ video: true, audio: true })
      .then((media) => {
        if (disposed) media.getTracks().forEach((track) => track.stop());
        else {
          localStream = media;
          setStream(media);
        }
      })
      .catch((error) => console.error("Error accessing media devices:", error));

    return () => {
      disposed = true;
      socket.removeAllListeners();
      socket.disconnect();
      socketRef.current = null;
      const active = current.current;
      current.current = null;
      active?.peer?.destroy();
      localStream?.getTracks().forEach((track) => track.stop());
    };
  }, [finish]);

  useEffect(() => {
    if (myVideo.current) myVideo.current.srcObject = stream;
    if (userVideo.current) userVideo.current.srcObject = remoteStream;
  });

  const createPeer = (active, initiator) => {
    const peer = new Peer({ initiator, trickle: false, stream });
    active.peer = peer;
    peer.on("stream", (media) => {
      if (current.current === active) setRemoteStream(media);
    });
    const onEnd = () => {
      if (current.current === active) finish(true);
    };
    peer.on("error", onEnd);
    peer.on("close", onEnd);
    return peer;
  };

  const answerCall = () => {
    const active = current.current;
    const socket = socketRef.current;
    if (!active?.signal || active.peer || !socket?.connected || !stream) return;
    try {
      const peer = createPeer(active, false);
      peer.on("signal", (signal) => {
        if (current.current === active && socket.connected) {
          socket.emit("answercall", { callId: active.callId, signal });
          setCallAccepted(true);
        }
      });
      peer.signal(active.signal);
    } catch {
      finish(true);
    }
  };

  const callUser = (id) => {
    const socket = socketRef.current;
    if (!id || id === socket?.id || !socket?.connected || current.current || !stream) return;
    const active = { callId: window.crypto.randomUUID() };
    current.current = active;
    setCallEnded(false);
    try {
      const peer = createPeer(active, true);
      peer.on("signal", (signalData) => {
        if (current.current !== active || !socket.connected) return;
        socket.timeout(5000).emit("calluser", {
          callId: active.callId, userToCall: id, signalData, name,
        }, (err, result) => {
          if (current.current === active && (err || !result?.ok)) finish(true);
        });
      });
    } catch {
      finish(true);
    }
  };
  const leaveCall = () => finish(true);

  return (
    <SocketContext.Provider
      value={{
        call,
        callAccepted,
        myVideo,
        userVideo,
        stream,
        setName,
        name,
        callEnded,
        me,
        callUser,
        leaveCall,
        answerCall,
        getVideoStream: () => navigator.mediaDevices.getUserMedia({ video: true, audio: true }),
        getAudioStream: () => navigator.mediaDevices.getUserMedia({ audio: true }),
      }}
    >
      {children}
    </SocketContext.Provider>
  );
};

SocketProvider.propTypes = {
  children: PropTypes.node.isRequired,
};
