import { createContext, useCallback, useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { io } from "socket.io-client";
// The browser build includes the stream shims needed during peer shutdown.
import Peer from "simple-peer/simplepeer.min.js";

export const LiveCallContext = createContext(null);
const MEDIA_TIMEOUT_MS = 25000;
const ANSWER_TIMEOUT_MS = 60000;

export const LiveCallProvider = ({ children, signalingUrl, getSocketTicket, relayConfig, leaseExpiresAt }) => {
  const [stream, setStream] = useState(null);
  const [me, setMe] = useState("");
  const [call, setCall] = useState({});
  const [callAccepted, setCallAccepted] = useState(false);
  const [callEnded, setCallEnded] = useState(false);
  const [name, setName] = useState("");
  const [peerConnected, setPeerConnected] = useState(false);
  const [connectionError, setConnectionError] = useState(null);
  const [answering, setAnswering] = useState(false);
  const [dialing, setDialing] = useState(false);
  const [mediaError, setMediaError] = useState(false);
  const [remoteStream, setRemoteStream] = useState(null);
  const [callClock, setCallClock] = useState(null);

  const socketRef = useRef(null);
  const current = useRef(null);

  const finish = useCallback((notify = false, error = null, disposition = null) => {
    const active = current.current;
    current.current = null;
    if (notify && active) {
      // A connected regular emit is ordered after the outgoing offer, unlike
      // volatile delivery, which can be dropped while transport is busy.
      if (socketRef.current?.connected) {
        socketRef.current.emit("endcall", { callId: active.callId, ...(disposition ? {disposition} : {}) });
      }
    }
    clearTimeout(active?.timeout);
    clearTimeout(active?.deadlineTimer);
    setCallClock(null);
    active?.peer?.destroy();
    setPeerConnected(false);
    setConnectionError(error);
    setDialing(false);
    setAnswering(false);
    setCall({});
    setRemoteStream(null);
    setCallAccepted(false);
    setCallEnded(Boolean(active));
  }, []);

  const startTimeout = useCallback((active, ms, error) => {
    clearTimeout(active.timeout);
    active.timeout = setTimeout(() => {
      if (current.current === active) finish(true, error);
    }, ms);
  }, [finish]);

  const applyCallDeadline = useCallback((active, serverDeadline) => {
    if (!getSocketTicket || !Number.isSafeInteger(leaseExpiresAt) ||
        !Number.isSafeInteger(serverDeadline) || serverDeadline <= 0 ||
        current.current !== active) return;
    const expiresAt = Math.min(active.expiresAt ?? Infinity, leaseExpiresAt, serverDeadline);
    if (expiresAt === active.expiresAt) return;
    clearTimeout(active.deadlineTimer);
    active.expiresAt = expiresAt;
    setCallClock({ callId: active.callId, expiresAt });
    active.deadlineTimer = setTimeout(() => {
      if (current.current === active) finish(false, "expired");
    }, Math.max(0, expiresAt - Date.now()));
  }, [finish, getSocketTicket, leaseExpiresAt]);

  useEffect(() => {
    let disposed = false;
    let localStream;
    let socket;
    const controller=new AbortController();
    let ticketTimer;
    const capture=()=>{
      const getMedia=navigator.mediaDevices?.getUserMedia;
      if (!getMedia) setMediaError(true);
      getMedia?.call(navigator.mediaDevices,{video:true,audio:true})
        .then(media=>{
          if (disposed || (getSocketTicket && !socket?.connected)) media.getTracks().forEach(track=>track.stop());
          else {localStream=media;setStream(media);}
        })
        .catch(()=>{if (!disposed) setMediaError(true);});
    };
    const start=async()=>{
      if (getSocketTicket) ticketTimer=setTimeout(()=>{controller.abort();if(!disposed)finish(false,"setup");},10000);
      const ticket=getSocketTicket ? await getSocketTicket(controller.signal) : null;
      clearTimeout(ticketTimer);
      if (disposed || controller.signal.aborted) return;
      socket = io(signalingUrl, {
        autoConnect:false,
        ...(getSocketTicket ? {transports:["websocket"],upgrade:false,reconnection:false,
          timeout:8000,forceNew:true,auth:{ticket}} : {}),
      });
      socketRef.current = socket;
      socket.on("connect", () => {
        setMe(socket.id);
        if (getSocketTicket) {socket.auth={};capture();}
      });
      socket.on("connect_error", () => {
        if(getSocketTicket) {socket.auth={};finish(false,"setup");}
      });
      socket.on("disconnect", () => {
        setMe("");
        if (getSocketTicket) {
          localStream?.getTracks().forEach(track=>track.stop());
          setStream(null);
        }
        finish(false,getSocketTicket ? "setup" : null);
      });
      socket.on("calluser", ({ callId, signal, from, name: callerName, expiresAt }) => {
        if (current.current) {
          socket.emit("endcall", { callId });
          return;
        }
        const active = { callId, signal, from };
        current.current = active;
        applyCallDeadline(active, expiresAt);
        setConnectionError(null);
        setCallEnded(false);
        setCall({ isReceivedCall: true, from, signal, name: callerName });
      });
      socket.on("callaccepted", ({ callId, signal, expiresAt }) => {
        const active = current.current;
        if (active?.callId !== callId || !active?.peer || active.answered) return;
        applyCallDeadline(active, expiresAt);
        try {
          active.answered = true;
          startTimeout(active, MEDIA_TIMEOUT_MS, "no-media");
          active.peer.signal(signal);
          setDialing(false);
          setCallAccepted(true);
        } catch {
          finish(true, "setup");
        }
      });
      socket.on("callended", ({ callId, reason }) => {
        if (current.current?.callId === callId) finish(false, getSocketTicket && (reason === "expired" || current.current.expiresAt <= Date.now()) ? "expired" : null);
      });
      socket.connect();
      if (!getSocketTicket) capture();
    };
    // StrictMode can tear down the first effect before network requests begin.
    Promise.resolve().then(()=>{
      if (!disposed) return start();
      return null;
    }).catch(()=>{if (!disposed) finish(false,"setup");}).finally(()=>clearTimeout(ticketTimer));

    return () => {
      disposed = true;
      clearTimeout(ticketTimer);
      controller.abort();
      socket?.removeAllListeners();
      if(socket){socket.auth={};socket.disconnect();}
      socketRef.current = null;
      const active = current.current;
      current.current = null;
      clearTimeout(active?.timeout);
      clearTimeout(active?.deadlineTimer);
      active?.peer?.destroy();
      localStream?.getTracks().forEach((track) => track.stop());
    };
  }, [finish, signalingUrl, startTimeout, getSocketTicket, applyCallDeadline]);

  const createPeer = (active, initiator) => {
    const peer = new Peer({ initiator, trickle: false, stream, ...(relayConfig ? {config:relayConfig} : {}) });
    active.peer = peer;
    startTimeout(active, initiator ? ANSWER_TIMEOUT_MS : MEDIA_TIMEOUT_MS, initiator ? "no-answer" : "no-media");
    peer.on("connect", () => {
      if (current.current !== active) return;
      active.transportConnected = true;
      if (active.remoteVideoPlaying) clearTimeout(active.timeout);
      setPeerConnected(true);
    });
    peer.on("stream", (media) => {
      if (current.current === active) {
        if (active.remoteMedia !== media) active.remoteVideoPlaying = false;
        active.remoteMedia = media;
        setRemoteStream(media);
      }
    });
    peer.on("error", () => { if (current.current === active) finish(true, "setup"); });
    peer.on("close", () => { if (current.current === active) finish(true); });
    return peer;
  };

  const answerCall = () => {
    const active = current.current;
    const socket = socketRef.current;
    if (!active?.signal || active.peer || !stream) return;
    if (!socket?.connected) { finish(false, "setup"); return; }
    setAnswering(true);
    try {
      const peer = createPeer(active, false);
      peer.on("signal", (signal) => {
        if (current.current === active && socket.connected) {
          socket.emit("answercall", { callId: active.callId, signal });
          setAnswering(false);
          setCallAccepted(true);
        }
      });
      peer.signal(active.signal);
    } catch {
      finish(true, "setup");
    }
  };

  const callUser = (id) => {
    const socket = socketRef.current;
    if (!id || id === socket?.id || !socket?.connected || current.current || !stream) return;
    const active = { callId: window.crypto.randomUUID() };
    current.current = active;
    setConnectionError(null);
    setDialing(true);
    setCallEnded(false);
    try {
      const peer = createPeer(active, true);
      peer.on("signal", (signalData) => {
        if (current.current !== active || !socket.connected) return;
        socket.timeout(5000).emit("calluser", {
          callId: active.callId, userToCall: id, signalData, name,
        }, (err, result) => {
          if (current.current !== active) return;
          if (err || !result?.ok) finish(true, getSocketTicket && result?.reason === "expired" ? "expired" : "setup");
          else applyCallDeadline(active, result.expiresAt);
        });
      });
    } catch {
      finish(true, "setup");
    }
  };
  const markRemoteVideoPlaying = (media) => {
    const active = current.current;
    if (!media || active?.remoteMedia !== media) return;
    active.remoteVideoPlaying = true;
    if (active.transportConnected) clearTimeout(active.timeout);
  };
  const leaveCall = () => finish(true,null,getSocketTicket && current.current?.transportConnected ? "hangup" : null);

  return (
    <LiveCallContext.Provider
      value={{
        call,
        callClock,
        dialing,
        answering,
        peerConnected,
        connectionError,
        mediaError,
        remoteStream,
        markRemoteVideoPlaying,
        callAccepted,
        stream,
        setName,
        name,
        callEnded,
        me,
        callUser,
        leaveCall,
        answerCall,
      }}
    >
      {children}
    </LiveCallContext.Provider>
  );
};

LiveCallProvider.propTypes = {
  children: PropTypes.node.isRequired,
  signalingUrl: PropTypes.string.isRequired,
};


