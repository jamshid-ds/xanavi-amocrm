/**
 * useLiveKit Hook
 *
 * Handles LiveKit connection for voice communication with the AI agent.
 * Manages room connection, audio tracks, and session lifecycle.
 */

import { useState, useRef, useCallback, useEffect } from 'react';
import httpClient from '@/helpers/httpClient';

/**
 * LiveKit connection states
 */
export const ConnectionState = {
  DISCONNECTED: 'disconnected',
  CONNECTING: 'connecting',
  CONNECTED: 'connected',
  RECONNECTING: 'reconnecting',
  ERROR: 'error',
};

/**
 * Hook for LiveKit voice connection
 *
 * @returns {Object} LiveKit controls and state
 */
export const useLiveKit = () => {
  const [connectionState, setConnectionState] = useState(ConnectionState.DISCONNECTED);
  const [roomName, setRoomName] = useState(null);
  const [error, setError] = useState(null);
  const [isMuted, setIsMuted] = useState(false);
  const [isAgentSpeaking, setIsAgentSpeaking] = useState(false);

  // Refs for LiveKit objects
  const roomRef = useRef(null);
  const localTrackRef = useRef(null);

  /**
   * Get LiveKit token from backend
   */
  const getToken = useCallback(async (customRoomName = null) => {
    try {
      const response = await httpClient.post('/livekit/token', {
        room_name: customRoomName,
      });
      return response;
    } catch (e) {
      console.error('[LiveKit] Failed to get token:', e);
      throw new Error('Failed to get LiveKit token');
    }
  }, []);

  /**
   * Connect to LiveKit room
   */
  const connect = useCallback(async () => {
    if (connectionState === ConnectionState.CONNECTING ||
        connectionState === ConnectionState.CONNECTED) {
      console.log('[LiveKit] Already connecting/connected');
      return roomName;
    }

    setConnectionState(ConnectionState.CONNECTING);
    setError(null);

    try {
      // Get token from backend
      const { token, room_name, livekit_url } = await getToken();
      setRoomName(room_name);

      console.log('[LiveKit] Connecting to room:', room_name);
      console.log('[LiveKit] URL:', livekit_url);

      // Dynamic import of LiveKit SDK
      const { Room, RoomEvent, Track, createLocalAudioTrack } = await import('livekit-client');

      // Create room
      const room = new Room({
        adaptiveStream: true,
        dynacast: true,
      });
      roomRef.current = room;

      // Set up event listeners
      room.on(RoomEvent.Connected, () => {
        console.log('[LiveKit] Connected to room');
        setConnectionState(ConnectionState.CONNECTED);
      });

      room.on(RoomEvent.Disconnected, () => {
        console.log('[LiveKit] Disconnected from room');
        setConnectionState(ConnectionState.DISCONNECTED);
        setRoomName(null);
      });

      room.on(RoomEvent.Reconnecting, () => {
        console.log('[LiveKit] Reconnecting...');
        setConnectionState(ConnectionState.RECONNECTING);
      });

      room.on(RoomEvent.Reconnected, () => {
        console.log('[LiveKit] Reconnected');
        setConnectionState(ConnectionState.CONNECTED);
      });

      room.on(RoomEvent.ParticipantConnected, (participant) => {
        console.log('[LiveKit] Participant connected:', participant.identity);
      });

      room.on(RoomEvent.TrackSubscribed, (track, publication, participant) => {
        console.log('[LiveKit] Track subscribed:', track.kind, 'from', participant.identity);

        if (track.kind === Track.Kind.Audio) {
          // Attach audio track to play
          const audioElement = document.createElement('audio');
          audioElement.id = `audio-${participant.identity}`;
          audioElement.autoplay = true;
          track.attach(audioElement);
          document.body.appendChild(audioElement);
        }
      });

      room.on(RoomEvent.TrackUnsubscribed, (track, publication, participant) => {
        console.log('[LiveKit] Track unsubscribed:', track.kind);
        track.detach();

        // Remove audio element
        const audioElement = document.getElementById(`audio-${participant.identity}`);
        if (audioElement) {
          audioElement.remove();
        }
      });

      room.on(RoomEvent.ActiveSpeakersChanged, (speakers) => {
        // Check if any speaker is an agent (not the local user)
        const agentSpeaking = speakers.some(s => s.identity.startsWith('agent'));
        setIsAgentSpeaking(agentSpeaking);
      });

      // Connect to room
      await room.connect(livekit_url, token);

      // Create and publish local audio track using the correct API
      const localTrack = await createLocalAudioTrack({
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      });
      localTrackRef.current = localTrack;

      await room.localParticipant.publishTrack(localTrack);
      console.log('[LiveKit] Local audio track published');

      return room_name;

    } catch (e) {
      console.error('[LiveKit] Connection error:', e);
      setError(e.message);
      setConnectionState(ConnectionState.ERROR);
      throw e;
    }
  }, [connectionState, roomName, getToken]);

  /**
   * Disconnect from LiveKit room
   */
  const disconnect = useCallback(async () => {
    console.log('[LiveKit] Disconnecting...');

    // Unpublish and stop local track
    if (localTrackRef.current) {
      try {
        localTrackRef.current.stop();
      } catch (e) {
        console.warn('[LiveKit] Error stopping local track:', e);
      }
      localTrackRef.current = null;
    }

    // Disconnect from room
    if (roomRef.current) {
      try {
        await roomRef.current.disconnect();
      } catch (e) {
        console.warn('[LiveKit] Error disconnecting:', e);
      }
      roomRef.current = null;
    }

    // Remove any remaining audio elements
    document.querySelectorAll('audio[id^="audio-"]').forEach(el => el.remove());

    setConnectionState(ConnectionState.DISCONNECTED);
    setRoomName(null);
    setIsMuted(false);
    setIsAgentSpeaking(false);
  }, []);

  /**
   * Toggle microphone mute
   */
  const toggleMute = useCallback(async () => {
    if (!localTrackRef.current) return;

    try {
      if (isMuted) {
        await localTrackRef.current.unmute();
        setIsMuted(false);
      } else {
        await localTrackRef.current.mute();
        setIsMuted(true);
      }
    } catch (e) {
      console.error('[LiveKit] Toggle mute error:', e);
    }
  }, [isMuted]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (roomRef.current) {
        roomRef.current.disconnect().catch(() => {});
      }
    };
  }, []);

  return {
    // State
    connectionState,
    isConnected: connectionState === ConnectionState.CONNECTED,
    isConnecting: connectionState === ConnectionState.CONNECTING,
    roomName,
    error,
    isMuted,
    isAgentSpeaking,

    // Actions
    connect,
    disconnect,
    toggleMute,
  };
};

export default useLiveKit;
