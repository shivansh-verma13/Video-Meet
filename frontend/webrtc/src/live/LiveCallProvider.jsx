import { createContext, useCallback, useEffect, useRef, useState } from "react";
import { roomCallFields } from "./call-rooms-client.js";
import { useRoomPresence } from "./useRoomPresence.js";
import PropTypes from "prop-types";
import { io } from "socket.io-client";
// The browser build includes the stream shims needed during peer shutdown.
import Peer from "simple-peer/simplepeer.min.js";

export const LiveCallContext = createContext(null);
const MEDIA_TIMEOUT_MS = 25000;
const ANSWER_TIMEOUT_MS = 60000;

// A chosen device is a preference (ideal), so an unplugged device falls back to the default instead of failing the call.
const constraintFor = (deviceId) => deviceId ? { deviceId: { ideal: deviceId } } : true;

export const LiveCallProvider = ({ children, signalingUrl, getSocketTicket, relayConfig, leaseExpiresAt, devices, room = "" }) => {
  // `room` is a server-created call link ID. Without it the provider behaves exactly as before (socket-ID calls).
  const presence = useRoomPresence(room);
  const { join: joinRoom, listen: listenRoom } = presence;
  const roomMode = Boolean(room);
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
  const [deviceState, setDeviceState] = useState({ audio: false, video: false });
  const [deviceBusy, setDeviceBusy] = useState({});
  const [deviceError, setDeviceError] = useState("");
  const [remoteCameraOff,setRemoteCameraOff]=useState(false);

  // Read through a ref so a changed choice can never restart the signalling connection.
  const devicesRef = useRef(devices);
  devicesRef.current = devices;
  const socketRef = useRef(null);
  const current = useRef(null);
  const localMedia = useRef(null);
  const switching = useRef(new Set());
  const blankVideoCleanup = useRef(null);
  const cameraOffRef=useRef(false);
  // A hang-up the server has not yet confirmed with `callended`. Disconnecting before then can overtake it, and
  // then the kept lines are never saved (FRONTEND-CONTRACT.md), so leaving waits on `settled()`.
  const hangup = useRef(null);
  const settled = useCallback(() => hangup.current?.promise ?? null, []);

  const announceCameraState=peer=>{
    if(peer?.connected){
      try{peer.send(cameraOffRef.current?"videomeet:camera-off":"videomeet:camera-on");}
      catch{/* The call remains usable if this optional status cannot be sent. */}
    }
  };

  const finish = useCallback((notify = false, error = null, disposition = null) => {
    const active = current.current;
    current.current = null;
    if (notify && active) {
      // A connected regular emit is ordered after the outgoing offer, unlike
      // volatile delivery, which can be dropped while transport is busy.
      if (socketRef.current?.connected) {
        socketRef.current.emit("endcall", { callId: active.callId, ...(disposition ? {disposition} : {}) });
        if (disposition === "hangup") {
          hangup.current?.done();
          let resolve;
          const record = { callId: active.callId, promise: new Promise(r => { resolve = r; }) };
          record.done = () => { clearTimeout(record.timer); if (hangup.current === record) hangup.current = null; resolve(); };
          record.timer = setTimeout(record.done, 4000);
          hangup.current = record;
        }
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
    setRemoteCameraOff(false);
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
    const lease = Number.isSafeInteger(leaseExpiresAt) ? leaseExpiresAt : Infinity;
    if (!(getSocketTicket && Number.isSafeInteger(leaseExpiresAt)) && !roomMode) return;
    if (!Number.isSafeInteger(serverDeadline) || serverDeadline <= 0 || current.current !== active) return;
    const expiresAt = Math.min(active.expiresAt ?? Infinity, lease, serverDeadline);
    if (expiresAt === active.expiresAt) return;
    clearTimeout(active.deadlineTimer);
    active.expiresAt = expiresAt;
    setCallClock({ callId: active.callId, expiresAt });
    active.deadlineTimer = setTimeout(() => {
      if (current.current === active) finish(false, "expired");
    }, Math.max(0, expiresAt - Date.now()));
  }, [finish, getSocketTicket, leaseExpiresAt, roomMode]);

  useEffect(() => {
    let disposed = false;
    let localStream;
    let socket;
    const controller=new AbortController();
    let ticketTimer;
    const capture=()=>{
      const getMedia=navigator.mediaDevices?.getUserMedia;
      if (!getMedia) setMediaError(true);
      getMedia?.call(navigator.mediaDevices,{video:constraintFor(devicesRef.current?.videoId),audio:constraintFor(devicesRef.current?.audioId)})
        .then(media=>{
          if (disposed || (getSocketTicket && !socket?.connected)) media.getTracks().forEach(track=>track.stop());
          else {localStream=media;localMedia.current=media;setStream(media);}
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
        if (roomMode) joinRoom(socket);
        if (getSocketTicket) {socket.auth={};capture();}
      });
      socket.on("connect_error", () => {
        if(getSocketTicket) {socket.auth={};finish(false,"setup");}
      });
      socket.on("disconnect", () => {
        hangup.current?.done();
        setMe("");
        if (getSocketTicket) {
          localMedia.current=null;
          blankVideoCleanup.current?.();
          blankVideoCleanup.current=null;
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
        if (hangup.current?.callId === callId) hangup.current.done();
        if (current.current?.callId === callId) finish(false, (getSocketTicket || roomMode) && (reason === "expired" || current.current.expiresAt <= Date.now()) ? "expired" : null);
      });
      if (roomMode) listenRoom(socket);
      socket.connect();
      if (!getSocketTicket) capture();
    };
    // StrictMode can tear down the first effect before network requests begin.
    Promise.resolve().then(()=>{
      if (!disposed) return start();
      return null;
    }).catch(()=>{if (!disposed) finish(false,"setup");}).finally(()=>clearTimeout(ticketTimer));

    return () => {
      // Leaving the page during a connected call ("Back to Home", browser Back) is a deliberate hang-up too.
      if ((getSocketTicket || roomMode) && current.current?.transportConnected) finish(true, null, "hangup");
      disposed = true;
      clearTimeout(ticketTimer);
      controller.abort();
      socket?.removeAllListeners();
      if (socket) {
        const close = () => { socket.auth = {}; socket.disconnect(); };
        const unconfirmed = hangup.current;
        if (unconfirmed && socket.connected) {
          // Camera, microphone and peer are released below right away; only signalling waits for `callended`.
          socket.on("callended", ({ callId }) => { if (callId === unconfirmed.callId) unconfirmed.done(); });
          void unconfirmed.promise.then(close);
        } else {
          unconfirmed?.done();
          close();
        }
      }
      socketRef.current = null;
      const active = current.current;
      current.current = null;
      clearTimeout(active?.timeout);
      clearTimeout(active?.deadlineTimer);
      active?.peer?.destroy();
      localMedia.current=null;
      blankVideoCleanup.current?.();
      blankVideoCleanup.current=null;
      localStream?.getTracks().forEach((track) => track.stop());
    };
  }, [finish, signalingUrl, startTimeout, getSocketTicket, applyCallDeadline, roomMode, joinRoom, listenRoom]);

  async function toggleDevice(kind) {
    const media=localMedia.current;
    if(!media||switching.current.has(kind)) return;
    const oldTrack=kind==="audio"?media.getAudioTracks()[0]:media.getVideoTracks()[0];
    if(!oldTrack)return;
    switching.current.add(kind);
    setDeviceBusy(prev=>({...prev,[kind]:true}));
    setDeviceError("");
    const turningOn=deviceState[kind];
    let nextTrack;
    let replacementCleanup;
    try {
      if(turningOn){
        const acquired=await navigator.mediaDevices.getUserMedia({audio:kind==="audio"&&constraintFor(devicesRef.current?.audioId),video:kind==="video"&&constraintFor(devicesRef.current?.videoId)});
        nextTrack=(kind==="audio"?acquired.getAudioTracks():acquired.getVideoTracks())[0];
        acquired.getTracks().filter(track=>track!==nextTrack).forEach(track=>track.stop());
        if(!nextTrack)throw Error("No device track");
      }else{
        // Stop the physical capture before starting any asynchronous work.
        oldTrack.enabled=false;
        oldTrack.stop();
        setDeviceState(prev=>({...prev,[kind]:true}));
        if(kind==="video"){
          cameraOffRef.current=true;
          announceCameraState(current.current?.peer);
          // A locally generated black frame preserves video negotiation even when
          // both participants enter a call with their cameras physically stopped.
          const canvas=document.createElement("canvas");
          canvas.width=640;canvas.height=360;
          if(typeof canvas.captureStream==="function"){
            const ctx=canvas.getContext("2d");
            if(ctx){
              const draw=()=>{ctx.fillStyle="#242f41";ctx.fillRect(0,0,canvas.width,canvas.height);};
              draw();
              const frames=canvas.captureStream(2);
              nextTrack=frames.getVideoTracks()[0];
              const timer=setInterval(draw,500);
              replacementCleanup=()=>{clearInterval(timer);nextTrack?.stop();};
            }
          }
        }
      }
      if(localMedia.current!==media){nextTrack?.stop();replacementCleanup?.();return;}
      if(nextTrack){
        const peer=current.current?.peer;
        // Await the native sender operation. simple-peer's replaceTrack API
        // does not expose its promise, so reacquisition failure would be hidden.
        const sender=peer?._pc?.getSenders().find(sender=>sender.track===oldTrack);
        if(peer&&!sender)throw Error("No media sender");
        if(sender)await sender.replaceTrack(nextTrack);
        if(localMedia.current!==media){nextTrack.stop();replacementCleanup?.();return;}
        media.removeTrack(oldTrack);
        media.addTrack(nextTrack);
        if(kind==="video"){
          blankVideoCleanup.current?.();
          blankVideoCleanup.current=replacementCleanup??null;
        }
        if(turningOn)oldTrack.stop();
      }
      if(turningOn){
        setDeviceState(prev=>({...prev,[kind]:false}));
        if(kind==="video"){
          cameraOffRef.current=false;
          announceCameraState(current.current?.peer);
        }
      }
    }catch{
      nextTrack?.stop();replacementCleanup?.();
      if(localMedia.current===media)setDeviceError(turningOn?"Couldn’t access that device. It remains off.":"Device stopped. Video may be unavailable until you turn it back on.");
    }finally{
      switching.current.delete(kind);
      setDeviceBusy(prev=>({...prev,[kind]:false}));
    }
  }

  const createPeer = (active, initiator) => {
    const peer = new Peer({ initiator, trickle: false, stream, ...(relayConfig ? {config:relayConfig} : {}) });
    active.peer = peer;
    startTimeout(active, initiator ? ANSWER_TIMEOUT_MS : MEDIA_TIMEOUT_MS, initiator ? "no-answer" : "no-media");
    peer.on("connect", () => {
      if (current.current !== active) return;
      active.transportConnected = true;
      if (active.remoteVideoPlaying) clearTimeout(active.timeout);
      setPeerConnected(true);
      announceCameraState(peer);
    });
    peer.on("data",data=>{
      if(current.current!==active||data.length>32)return;
      const message=typeof data==="string"?data:new TextDecoder().decode(data);
      if(message==="videomeet:camera-off")setRemoteCameraOff(true);
      else if(message==="videomeet:camera-on")setRemoteCameraOff(false);
    });
    peer.on("stream", (media) => {
      if (current.current === active) {
        if (active.remoteMedia !== media) active.remoteVideoPlaying = false;
        active.remoteMedia = media;
        setRemoteStream(media);
      }
    });
    peer.on("error", error => {
      if (current.current !== active) return;
      // After a connection, a closed data channel is the other person hanging up, not a failed call.
      finish(true, !active.transportConnected ? "setup" : error?.code === "ERR_DATA_CHANNEL" ? null : "dropped");
    });
    peer.on("close", () => { if (current.current === active) finish(true); });
    return peer;
  };

  const answerCall = () => {
    const active = current.current;
    const socket = socketRef.current;
    if (!active?.signal || active.peer || !stream || switching.current.size) return;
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
    if ((!roomMode && (!id || id === socket?.id)) || !socket?.connected || current.current || !stream || switching.current.size) return;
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
          callId: active.callId, ...(roomMode ? roomCallFields(room) : { userToCall: id }), signalData, name,
        }, (err, result) => {
          if (current.current !== active) return;
          if (err || !result?.ok) finish(true, (getSocketTicket || roomMode) && result?.reason === "expired" ? "expired" : "setup");
          else applyCallDeadline(active, result.expiresAt);
        });
      });
    } catch {
      finish(true, "setup");
    }
  };
  // In a call link the guest dials as soon as the server says the host is present and media is ready.
  // One automatic attempt per arrival: a failed call is retried by the person, not in a loop.
  const dialRef = useRef(callUser);
  dialRef.current = callUser;
  const autoDialed = useRef(false);
  const { status: roomStatus, role: roomRole, peerPresent } = presence.room;
  useEffect(() => {
    if (!roomMode) return;
    if (!peerPresent) { autoDialed.current = false; return; }
    if (roomRole !== "guest" || autoDialed.current || !stream || !me || current.current) return;
    autoDialed.current = true;
    dialRef.current();
  }, [roomMode, roomStatus, roomRole, peerPresent, stream, me]);
  const markRemoteVideoPlaying = (media) => {
    const active = current.current;
    if (!media || active?.remoteMedia !== media) return;
    active.remoteVideoPlaying = true;
    if (active.transportConnected) clearTimeout(active.timeout);
  };
  const leaveCall = () => finish(true,null,(getSocketTicket || roomMode) && current.current?.transportConnected ? "hangup" : null);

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
        remoteCameraOff,
        markRemoteVideoPlaying,
        callAccepted,
        stream,
        deviceState,
        deviceBusy,
        deviceError,
        toggleDevice,
        setName,
        name,
        callEnded,
        me,
        callUser,
        room: presence.room,
        roomId: room,
        leaveCall,
        settled,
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


