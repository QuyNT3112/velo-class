'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Socket } from 'socket.io-client';
import type { Participant } from '@/types';

const RTC_CONFIG: RTCConfiguration = {
  iceServers: [
    { urls: 'stun:stun.l.google.com:19302' },
    { urls: 'stun:stun1.l.google.com:19302' },
  ],
};

function getAdaptiveProfile(participantCount: number) {
  if (participantCount <= 4) {
    return { width: 1280, height: 720, frameRate: 30, maxBitrate: 1_200_000, scaleDownBy: 1 };
  }
  if (participantCount <= 12) {
    return { width: 640, height: 360, frameRate: 24, maxBitrate: 450_000, scaleDownBy: 1.5 };
  }
  return { width: 320, height: 240, frameRate: 15, maxBitrate: 180_000, scaleDownBy: 2 };
}

interface PeerEntry {
  pc: RTCPeerConnection;
  makingOffer: boolean;
  ignoreOffer: boolean;
  isPolite: boolean;
}

export function useWebRTC(
  roomId: string,
  socket: Socket | null,
  participants: Participant[]
) {
  const [localCamStream, setLocalCamStream] = useState<MediaStream | null>(null);
  const [localScreenStream, setLocalScreenStream] = useState<MediaStream | null>(null);
  const [remoteStreams, setRemoteStreams] = useState<Record<string, MediaStream[]>>({});

  const localCamRef = useRef<MediaStream | null>(null);
  const localScreenRef = useRef<MediaStream | null>(null);
  const peersRef = useRef<Map<string, PeerEntry>>(new Map());
  const participantCountRef = useRef<number>(participants.length);
  participantCountRef.current = participants.length;

  const applySenderLimits = useCallback(async (pc: RTCPeerConnection, count: number) => {
    const profile = getAdaptiveProfile(count);
    for (const sender of pc.getSenders()) {
      if (sender.track?.kind !== 'video') continue;
      try {
        const params = sender.getParameters();
        if (!params.encodings || params.encodings.length === 0) {
          params.encodings = [{}];
        }
        params.encodings[0].maxBitrate = profile.maxBitrate;
        params.encodings[0].scaleResolutionDownBy = profile.scaleDownBy;
        await sender.setParameters(params);
      } catch {
        // Ignore browsers that restrict setParameters before negotiation completes
      }
    }
  }, []);

  const syncTracksToPeer = useCallback((pc: RTCPeerConnection) => {
    const existingTrackIds = new Set(
      pc.getSenders().map((s) => s.track?.id).filter((id): id is string => Boolean(id))
    );
    const streams = [localCamRef.current, localScreenRef.current].filter(
      (s): s is MediaStream => Boolean(s)
    );
    for (const stream of streams) {
      for (const track of stream.getTracks()) {
        if (!existingTrackIds.has(track.id)) {
          pc.addTrack(track, stream);
        }
      }
    }
  }, []);

  const removePeer = useCallback((peerSocketId: string) => {
    const entry = peersRef.current.get(peerSocketId);
    if (entry) {
      entry.pc.close();
      peersRef.current.delete(peerSocketId);
    }
    setRemoteStreams((prev) => {
      if (!(peerSocketId in prev)) return prev;
      const next = { ...prev };
      delete next[peerSocketId];
      return next;
    });
  }, []);

  const getOrCreatePeer = useCallback(
    (peerSocketId: string): PeerEntry | null => {
      if (!socket || !socket.id || peerSocketId === socket.id) return null;
      const existing = peersRef.current.get(peerSocketId);
      if (existing) return existing;

      const pc = new RTCPeerConnection(RTC_CONFIG);
      const entry: PeerEntry = {
        pc,
        makingOffer: false,
        ignoreOffer: false,
        isPolite: socket.id < peerSocketId,
      };
      peersRef.current.set(peerSocketId, entry);

      pc.onicecandidate = (e) => {
        if (e.candidate) {
          socket.emit('webrtc:ice-candidate', {
            targetSocketId: peerSocketId,
            candidate: e.candidate,
          });
        }
      };

      pc.ontrack = (e) => {
        const incomingStream = e.streams[0];
        if (!incomingStream) return;
        setRemoteStreams((prev) => {
          const list = prev[peerSocketId] || [];
          if (list.some((s) => s.id === incomingStream.id)) {
            return { ...prev, [peerSocketId]: [...list] };
          }
          return { ...prev, [peerSocketId]: [...list, incomingStream] };
        });

        e.track.onended = () => {
          setRemoteStreams((prev) => {
            const list = (prev[peerSocketId] || []).filter((s) => s.id !== incomingStream.id);
            return { ...prev, [peerSocketId]: list };
          });
        };
      };

      pc.onnegotiationneeded = async () => {
        try {
          entry.makingOffer = true;
          await pc.setLocalDescription();
          if (pc.localDescription) {
            socket.emit('webrtc:offer', {
              targetSocketId: peerSocketId,
              offer: pc.localDescription,
            });
          }
        } catch {
          // Ignore transient negotiation errors
        } finally {
          entry.makingOffer = false;
        }
      };

      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed' || pc.connectionState === 'closed') {
          removePeer(peerSocketId);
        }
      };

      syncTracksToPeer(pc);
      void applySenderLimits(pc, participantCountRef.current);
      return entry;
    },
    [socket, syncTracksToPeer, applySenderLimits, removePeer]
  );

  // Sync peer connections with current room participants
  useEffect(() => {
    if (!socket?.id) return;
    const activeIds = new Set(participants.map((p) => p.socketId));

    for (const p of participants) {
      if (p.socketId !== socket.id) {
        const entry = getOrCreatePeer(p.socketId);
        if (entry) {
          void applySenderLimits(entry.pc, participants.length);
        }
      }
    }

    for (const existingId of Array.from(peersRef.current.keys())) {
      if (!activeIds.has(existingId)) {
        removePeer(existingId);
      }
    }
  }, [participants, socket, getOrCreatePeer, removePeer, applySenderLimits]);

  // Listen to WebRTC signaling messages from backend-node
  useEffect(() => {
    if (!socket) return;

    const onOffer = async ({
      fromSocketId,
      offer,
    }: {
      fromSocketId: string;
      offer: RTCSessionDescriptionInit;
    }) => {
      const entry = getOrCreatePeer(fromSocketId);
      if (!entry) return;
      const { pc } = entry;
      const offerCollision = entry.makingOffer || pc.signalingState !== 'stable';
      entry.ignoreOffer = !entry.isPolite && offerCollision;
      if (entry.ignoreOffer) return;

      try {
        await pc.setRemoteDescription(offer);
        await pc.setLocalDescription();
        if (pc.localDescription) {
          socket.emit('webrtc:answer', {
            targetSocketId: fromSocketId,
            answer: pc.localDescription,
          });
        }
      } catch {
        // Ignore stale SDP errors
      }
    };

    const onAnswer = async ({
      fromSocketId,
      answer,
    }: {
      fromSocketId: string;
      answer: RTCSessionDescriptionInit;
    }) => {
      const entry = peersRef.current.get(fromSocketId);
      if (!entry) return;
      try {
        await entry.pc.setRemoteDescription(answer);
      } catch {
        // Ignore stale SDP answer
      }
    };

    const onIceCandidate = async ({
      fromSocketId,
      candidate,
    }: {
      fromSocketId: string;
      candidate: RTCIceCandidateInit;
    }) => {
      const entry = peersRef.current.get(fromSocketId);
      if (!entry) return;
      try {
        await entry.pc.addIceCandidate(candidate);
      } catch {
        if (!entry.ignoreOffer) {
          // Ignore invalid candidate during renegotiation
        }
      }
    };

    socket.on('webrtc:offer', onOffer);
    socket.on('webrtc:answer', onAnswer);
    socket.on('webrtc:ice-candidate', onIceCandidate);
    return () => {
      socket.off('webrtc:offer', onOffer);
      socket.off('webrtc:answer', onAnswer);
      socket.off('webrtc:ice-candidate', onIceCandidate);
    };
  }, [socket, getOrCreatePeer]);

  // Cleanup all local media & peer connections on unmount
  useEffect(() => {
    return () => {
      localCamRef.current?.getTracks().forEach((t) => t.stop());
      localScreenRef.current?.getTracks().forEach((t) => t.stop());
      for (const entry of Array.from(peersRef.current.values())) {
        entry.pc.close();
      }
      peersRef.current.clear();
    };
  }, []);

  const attachStreamToAllPeers = useCallback(
    (stream: MediaStream) => {
      for (const entry of Array.from(peersRef.current.values())) {
        for (const track of stream.getTracks()) {
          entry.pc.addTrack(track, stream);
        }
        void applySenderLimits(entry.pc, participantCountRef.current);
      }
    },
    [applySenderLimits]
  );

  const detachStreamFromAllPeers = useCallback((stream: MediaStream | null) => {
    if (!stream) return;
    const trackIds = new Set(stream.getTracks().map((t) => t.id));
    for (const entry of Array.from(peersRef.current.values())) {
      for (const sender of entry.pc.getSenders()) {
        if (sender.track && trackIds.has(sender.track.id)) {
          entry.pc.removeTrack(sender);
        }
      }
    }
    stream.getTracks().forEach((t) => t.stop());
  }, []);

  const startCamera = useCallback(
    async (audioEnabled: boolean) => {
      const profile = getAdaptiveProfile(participantCountRef.current);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: profile.width },
          height: { ideal: profile.height },
          frameRate: { ideal: profile.frameRate },
        },
        audio: audioEnabled,
      });
      localCamRef.current = stream;
      setLocalCamStream(stream);
      attachStreamToAllPeers(stream);
      return stream;
    },
    [attachStreamToAllPeers]
  );

  const stopCamera = useCallback(() => {
    detachStreamFromAllPeers(localCamRef.current);
    localCamRef.current = null;
    setLocalCamStream(null);
  }, [detachStreamFromAllPeers]);

  const setMicEnabled = useCallback((enabled: boolean) => {
    localCamRef.current?.getAudioTracks().forEach((t) => {
      t.enabled = enabled;
    });
  }, []);

  const startScreenShare = useCallback(
    async (surface: 'monitor' | 'window' | 'browser', shareAudio: boolean, onEnded: () => void) => {
      const displayMediaOptions: DisplayMediaStreamOptions & {
        video: MediaTrackConstraints & { displaySurface?: string };
      } = {
        video: { displaySurface: surface },
        audio: shareAudio,
      };
      const stream = await navigator.mediaDevices.getDisplayMedia(displayMediaOptions);
      localScreenRef.current = stream;
      setLocalScreenStream(stream);
      attachStreamToAllPeers(stream);

      const videoTrack = stream.getVideoTracks()[0];
      if (videoTrack) {
        videoTrack.onended = () => {
          detachStreamFromAllPeers(localScreenRef.current);
          localScreenRef.current = null;
          setLocalScreenStream(null);
          onEnded();
        };
      }
      return stream;
    },
    [attachStreamToAllPeers, detachStreamFromAllPeers]
  );

  const stopScreenShare = useCallback(() => {
    detachStreamFromAllPeers(localScreenRef.current);
    localScreenRef.current = null;
    setLocalScreenStream(null);
  }, [detachStreamFromAllPeers]);

  return {
    localCamStream,
    localScreenStream,
    remoteStreams,
    startCamera,
    stopCamera,
    setMicEnabled,
    startScreenShare,
    stopScreenShare,
  };
}
