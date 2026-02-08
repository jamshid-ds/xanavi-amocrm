/**
 * useVoiceCommands Hook
 *
 * Connects to the backend WebSocket to receive voice commands from the AI agent.
 * Commands are executed to control the UI (set filters, navigate, search, etc.)
 */

import { useState, useEffect, useRef, useCallback } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { toast } from 'react-toastify';

// WebSocket URL - same base as API
const getWsUrl = () => {
  const apiUrl = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';
  // Convert http(s) to ws(s)
  return apiUrl.replace(/^http/, 'ws').replace(/\/api$/, '') + '/api/voice/ws';
};

/**
 * Hook for receiving and executing voice commands
 *
 * @param {Object} options
 * @param {string} options.roomName - LiveKit room name for command routing
 * @param {boolean} options.enabled - Whether to connect to WebSocket
 * @returns {Object} { isConnected, lastCommand, error }
 */
export const useVoiceCommands = ({ roomName = null, enabled = false } = {}) => {
  const [isConnected, setIsConnected] = useState(false);
  const [lastCommand, setLastCommand] = useState(null);
  const [error, setError] = useState(null);

  const wsRef = useRef(null);
  const reconnectTimeoutRef = useRef(null);
  const pingIntervalRef = useRef(null);

  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();

  // Command executors
  const executeCommand = useCallback((command, params) => {
    console.log('[VoiceCommand] Executing:', command, params);
    setLastCommand({ command, params, timestamp: new Date() });

    switch (command) {
      case 'setTimeFilter':
        handleSetTimeFilter(params);
        break;
      case 'setOperatorFilter':
        handleSetOperatorFilter(params);
        break;
      case 'navigateTo':
        handleNavigateTo(params);
        break;
      case 'search':
        handleSearch(params);
        break;
      case 'setSourceFilter':
        handleSetSourceFilter(params);
        break;
      case 'clearFilters':
        handleClearFilters();
        break;
      case 'showNotification':
        handleShowNotification(params);
        break;
      default:
        console.warn('[VoiceCommand] Unknown command:', command);
    }
  }, [navigate, searchParams, setSearchParams]);

  // Handler: Set time filter
  const handleSetTimeFilter = useCallback((params) => {
    const { filter } = params;
    const newParams = new URLSearchParams(searchParams);

    if (filter === 'all_time') {
      newParams.delete('time_filter');
      newParams.delete('start_date');
      newParams.delete('end_date');
    } else {
      newParams.set('time_filter', filter);
      newParams.delete('start_date');
      newParams.delete('end_date');
    }

    newParams.set('page', '1'); // Reset to first page
    setSearchParams(newParams);

    toast.success(`Vaqt filtri o'rnatildi: ${filter}`, { autoClose: 2000 });
  }, [searchParams, setSearchParams]);

  // Handler: Set operator filter
  const handleSetOperatorFilter = useCallback((params) => {
    const { operator_name, operator_id } = params;
    const newParams = new URLSearchParams(searchParams);

    if (operator_id) {
      newParams.set('operator_id', operator_id);
    } else if (operator_name) {
      // Search by name - set search parameter
      newParams.set('search', operator_name);
    }

    newParams.set('page', '1');
    setSearchParams(newParams);

    toast.success(`Operator filtri: ${operator_name || operator_id}`, { autoClose: 2000 });
  }, [searchParams, setSearchParams]);

  // Handler: Navigate to page
  const handleNavigateTo = useCallback((params) => {
    const { page } = params;
    const pageRoutes = {
      'calls': '/calls',
      'operators': '/operators',
      'dashboard': '/dashboards',
      'objections': '/objections',
      'chat': '/chat',
    };

    const route = pageRoutes[page];
    if (route) {
      navigate(route);
      toast.info(`Sahifa: ${page}`, { autoClose: 1500 });
    }
  }, [navigate]);

  // Handler: Search
  const handleSearch = useCallback((params) => {
    const { query } = params;
    const newParams = new URLSearchParams(searchParams);

    newParams.set('search', query);
    newParams.set('page', '1');
    setSearchParams(newParams);

    toast.info(`Qidiruv: ${query}`, { autoClose: 2000 });
  }, [searchParams, setSearchParams]);

  // Handler: Set source filter
  const handleSetSourceFilter = useCallback((params) => {
    const { sources } = params;
    const newParams = new URLSearchParams(searchParams);

    if (sources && sources.length > 0) {
      newParams.set('source_types', sources.join(','));
    } else {
      newParams.delete('source_types');
    }

    newParams.set('page', '1');
    setSearchParams(newParams);

    toast.success(`Manba filtri: ${sources?.join(', ')}`, { autoClose: 2000 });
  }, [searchParams, setSearchParams]);

  // Handler: Clear all filters
  const handleClearFilters = useCallback(() => {
    const newParams = new URLSearchParams();
    // Keep only essential params
    setSearchParams(newParams);

    toast.info('Filterlar tozalandi', { autoClose: 2000 });
  }, [setSearchParams]);

  // Handler: Show notification
  const handleShowNotification = useCallback((params) => {
    const { message, type = 'info' } = params;
    const toastFn = toast[type] || toast.info;
    toastFn(message, { autoClose: 3000 });
  }, []);

  // WebSocket connection
  useEffect(() => {
    if (!enabled) {
      // Cleanup existing connection
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setIsConnected(false);
      return;
    }

    const connect = () => {
      try {
        // Get auth token
        const authDataStr = localStorage.getItem('_DARKONE_AUTH_KEY_');
        if (!authDataStr) {
          setError('No auth token');
          return;
        }

        const authData = JSON.parse(authDataStr);
        const token = authData.token;

        if (!token) {
          setError('No auth token');
          return;
        }

        // Build WebSocket URL with token and room
        let wsUrl = `${getWsUrl()}?token=${encodeURIComponent(token)}`;
        if (roomName) {
          wsUrl += `&room=${encodeURIComponent(roomName)}`;
        }

        console.log('[VoiceCommand] Connecting to WebSocket:', wsUrl.replace(token, '***'));

        const ws = new WebSocket(wsUrl);
        wsRef.current = ws;

        ws.onopen = () => {
          console.log('[VoiceCommand] WebSocket connected');
          setIsConnected(true);
          setError(null);

          // Start ping interval
          pingIntervalRef.current = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
              ws.send(JSON.stringify({ type: 'ping' }));
            }
          }, 25000);
        };

        ws.onmessage = (event) => {
          try {
            const data = JSON.parse(event.data);
            console.log('[VoiceCommand] Received:', data);

            if (data.type === 'command') {
              executeCommand(data.command, data.params);
            } else if (data.type === 'connected') {
              console.log('[VoiceCommand] Server confirmed connection:', data);
            } else if (data.type === 'pong') {
              // Ping response, ignore
            }
          } catch (e) {
            console.error('[VoiceCommand] Failed to parse message:', e);
          }
        };

        ws.onerror = (event) => {
          console.error('[VoiceCommand] WebSocket error:', event);
          setError('WebSocket error');
        };

        ws.onclose = (event) => {
          console.log('[VoiceCommand] WebSocket closed:', event.code, event.reason);
          setIsConnected(false);

          // Clear ping interval
          if (pingIntervalRef.current) {
            clearInterval(pingIntervalRef.current);
          }

          // Reconnect after delay if enabled
          if (enabled && event.code !== 1000) {
            reconnectTimeoutRef.current = setTimeout(() => {
              console.log('[VoiceCommand] Reconnecting...');
              connect();
            }, 3000);
          }
        };
      } catch (e) {
        console.error('[VoiceCommand] Failed to connect:', e);
        setError(e.message);
      }
    };

    connect();

    // Cleanup
    return () => {
      if (reconnectTimeoutRef.current) {
        clearTimeout(reconnectTimeoutRef.current);
      }
      if (pingIntervalRef.current) {
        clearInterval(pingIntervalRef.current);
      }
      if (wsRef.current) {
        wsRef.current.close(1000, 'Component unmounted');
        wsRef.current = null;
      }
    };
  }, [enabled, roomName, executeCommand]);

  return {
    isConnected,
    lastCommand,
    error,
  };
};

export default useVoiceCommands;
