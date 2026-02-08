/**
 * VoiceButton Component
 *
 * A floating button that enables voice control of the Xanavi dashboard.
 * When pressed, connects to LiveKit for audio and WebSocket for commands.
 */

import { useState, useCallback } from 'react';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { useLiveKit, ConnectionState } from '@/hooks/useLiveKit';
import { useVoiceCommands } from '@/hooks/useVoiceCommands';
import './VoiceButton.css';

const VoiceButton = () => {
  const [isExpanded, setIsExpanded] = useState(false);

  // LiveKit for voice
  const {
    connectionState,
    isConnected,
    isConnecting,
    roomName,
    error: livekitError,
    isMuted,
    isAgentSpeaking,
    connect,
    disconnect,
    toggleMute,
  } = useLiveKit();

  // WebSocket for commands
  const {
    isConnected: wsConnected,
    lastCommand,
    error: wsError,
  } = useVoiceCommands({
    roomName,
    enabled: isConnected,
  });

  // Handle main button click
  const handleToggle = useCallback(async () => {
    if (isConnected) {
      await disconnect();
      setIsExpanded(false);
    } else if (!isConnecting) {
      try {
        await connect();
        setIsExpanded(true);
      } catch (e) {
        console.error('[VoiceButton] Connection failed:', e);
      }
    }
  }, [isConnected, isConnecting, connect, disconnect]);

  // Get button state
  const getButtonState = () => {
    if (isConnecting) return 'connecting';
    if (isConnected && isAgentSpeaking) return 'agent-speaking';
    if (isConnected && !isMuted) return 'listening';
    if (isConnected && isMuted) return 'muted';
    return 'idle';
  };

  const buttonState = getButtonState();

  // Get status text
  const getStatusText = () => {
    switch (buttonState) {
      case 'connecting':
        return 'Ulanmoqda...';
      case 'agent-speaking':
        return 'AI gapirmoqda...';
      case 'listening':
        return 'Tinglamoqda...';
      case 'muted':
        return 'Mikrofon o\'chiq';
      default:
        return 'Ovozli yordamchi';
    }
  };

  return (
    <div className={`voice-button-container ${isExpanded ? 'expanded' : ''}`}>
      {/* Status panel (shown when expanded) */}
      {isExpanded && (
        <div className="voice-status-panel">
          <div className="voice-status-header">
            <div className="voice-status-indicator">
              <span className={`status-dot ${buttonState}`}></span>
              <span className="status-text">{getStatusText()}</span>
            </div>
            <button
              className="voice-close-btn"
              onClick={() => {
                disconnect();
                setIsExpanded(false);
              }}
            >
              <IconifyIcon icon="solar:close-circle-linear" height={20} />
            </button>
          </div>

          {/* Connection status */}
          <div className="voice-connection-status">
            <div className="connection-item">
              <IconifyIcon
                icon={isConnected ? 'solar:check-circle-bold' : 'solar:close-circle-bold'}
                height={16}
                style={{ color: isConnected ? '#22c55e' : '#ef4444' }}
              />
              <span>LiveKit</span>
            </div>
            <div className="connection-item">
              <IconifyIcon
                icon={wsConnected ? 'solar:check-circle-bold' : 'solar:close-circle-bold'}
                height={16}
                style={{ color: wsConnected ? '#22c55e' : '#ef4444' }}
              />
              <span>Commands</span>
            </div>
          </div>

          {/* Last command indicator */}
          {lastCommand && (
            <div className="voice-last-command">
              <IconifyIcon icon="solar:command-linear" height={14} />
              <span>{lastCommand.command}</span>
            </div>
          )}

          {/* Mute button */}
          {isConnected && (
            <button
              className={`voice-mute-btn ${isMuted ? 'muted' : ''}`}
              onClick={toggleMute}
            >
              <IconifyIcon
                icon={isMuted ? 'solar:microphone-off-bold' : 'solar:microphone-bold'}
                height={20}
              />
              <span>{isMuted ? 'Yoqish' : 'O\'chirish'}</span>
            </button>
          )}

          {/* Error display */}
          {(livekitError || wsError) && (
            <div className="voice-error">
              <IconifyIcon icon="solar:danger-triangle-linear" height={16} />
              <span>{livekitError || wsError}</span>
            </div>
          )}

          {/* Instructions */}
          <div className="voice-instructions">
            <p>Ovoz orqali buyruq bering:</p>
            <ul>
              <li>"Bugungi qo'ng'iroqlarni ko'rsat"</li>
              <li>"Operatorlar sahifasini och"</li>
              <li>"Aziz operatorini qidir"</li>
            </ul>
          </div>
        </div>
      )}

      {/* Main button */}
      <button
        className={`voice-main-btn ${buttonState}`}
        onClick={handleToggle}
        disabled={isConnecting}
      >
        <div className="voice-btn-inner">
          {isConnecting ? (
            <div className="voice-spinner"></div>
          ) : (
            <IconifyIcon
              icon={
                isConnected
                  ? isAgentSpeaking
                    ? 'solar:soundwave-bold'
                    : isMuted
                      ? 'solar:microphone-off-bold'
                      : 'solar:microphone-bold'
                  : 'solar:microphone-2-bold'
              }
              height={28}
            />
          )}
        </div>

        {/* Pulse animation when listening */}
        {buttonState === 'listening' && (
          <>
            <span className="voice-pulse pulse-1"></span>
            <span className="voice-pulse pulse-2"></span>
          </>
        )}

        {/* Wave animation when agent speaking */}
        {buttonState === 'agent-speaking' && (
          <span className="voice-wave"></span>
        )}
      </button>
    </div>
  );
};

export default VoiceButton;
