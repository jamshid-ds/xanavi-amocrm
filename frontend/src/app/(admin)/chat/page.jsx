import { useState, useRef, useEffect } from 'react';
import { Col, Row, Modal, Form, Button } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { useTranslation } from 'react-i18next';
import httpClient from '@/helpers/httpClient';

const styles = `
  .chat-page {
    position: relative;
    min-height: calc(100vh - 140px);
  }

  .chat-container {
    height: calc(100vh - 200px);
    min-height: 500px;
    display: flex;
    flex-direction: column;
    background: linear-gradient(145deg, rgba(26, 31, 44, 0.8) 0%, rgba(20, 24, 35, 0.9) 100%);
    backdrop-filter: blur(20px);
    border-radius: 28px;
    border: 1px solid rgba(255, 255, 255, 0.06);
    overflow: hidden;
    box-shadow:
      0 0 0 1px rgba(190, 255, 29, 0.03),
      0 20px 50px -10px rgba(0, 0, 0, 0.5),
      0 0 100px -20px rgba(190, 255, 29, 0.1);
    position: relative;
  }

  .chat-container::before {
    content: '';
    position: absolute;
    top: 0;
    left: 0;
    right: 0;
    height: 200px;
    background: radial-gradient(ellipse at 50% 0%, rgba(190, 255, 29, 0.08) 0%, transparent 70%);
    pointer-events: none;
  }

  /* Header */
  .chat-header {
    padding: 20px 28px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    display: flex;
    align-items: center;
    justify-content: space-between;
    position: relative;
    z-index: 1;
  }

  .chat-header-left {
    display: flex;
    align-items: center;
    gap: 16px;
  }

  .chat-header-avatar {
    width: 52px;
    height: 52px;
    border-radius: 16px;
    background: linear-gradient(135deg, #BEFF1D 0%, #7ed321 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    position: relative;
    box-shadow: 0 4px 20px rgba(190, 255, 29, 0.3);
  }

  .chat-header-avatar::before {
    content: '';
    position: absolute;
    inset: -3px;
    border-radius: 18px;
    background: linear-gradient(135deg, rgba(190, 255, 29, 0.5) 0%, transparent 50%);
    z-index: -1;
    animation: pulse-glow 3s ease-in-out infinite;
  }

  @keyframes pulse-glow {
    0%, 100% { opacity: 0.5; transform: scale(1); }
    50% { opacity: 0.8; transform: scale(1.05); }
  }

  .chat-header-info h5 {
    margin: 0;
    font-weight: 600;
    font-size: 17px;
    background: linear-gradient(135deg, #fff 0%, #b8b8b8 100%);
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
  }

  .chat-header-status {
    display: flex;
    align-items: center;
    gap: 6px;
    font-size: 13px;
    color: #787B84;
  }

  .status-dot {
    width: 8px;
    height: 8px;
    background: #22c55e;
    border-radius: 50%;
    box-shadow: 0 0 8px #22c55e;
    animation: status-pulse 2s ease-in-out infinite;
  }

  @keyframes status-pulse {
    0%, 100% { box-shadow: 0 0 8px #22c55e; }
    50% { box-shadow: 0 0 16px #22c55e, 0 0 24px rgba(34, 197, 94, 0.3); }
  }

  .chat-header-actions {
    display: flex;
    gap: 8px;
  }

  .header-action-btn {
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.2s;
    color: #787B84;
  }

  .header-action-btn:hover {
    background: rgba(190, 255, 29, 0.1);
    border-color: rgba(190, 255, 29, 0.3);
    color: #BEFF1D;
  }

  /* Bot Selector */
  .bot-selector {
    position: relative;
    min-width: 200px;
  }

  .bot-selector-btn {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 8px 14px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 12px;
    cursor: pointer;
    transition: all 0.2s;
    width: 100%;
  }

  .bot-selector-btn:hover {
    background: rgba(190, 255, 29, 0.1);
    border-color: rgba(190, 255, 29, 0.3);
  }

  .bot-selector-icon {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    background: linear-gradient(135deg, #BEFF1D 0%, #7ed321 100%);
    display: flex;
    align-items: center;
    justify-content: center;
    flex-shrink: 0;
  }

  .bot-selector-icon.default {
    background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%);
  }

  .bot-selector-info {
    flex: 1;
    text-align: left;
    min-width: 0;
  }

  .bot-selector-name {
    font-size: 14px;
    font-weight: 500;
    color: #fff;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  .bot-selector-type {
    font-size: 11px;
    color: #787B84;
  }

  .bot-selector-arrow {
    color: #787B84;
    transition: transform 0.2s;
  }

  .bot-selector-arrow.open {
    transform: rotate(180deg);
  }

  .bot-dropdown-fixed {
    animation: dropdownFadeIn 0.2s ease;
  }

  @keyframes dropdownFadeIn {
    from { opacity: 0; transform: translateY(-10px); }
    to { opacity: 1; transform: translateY(0); }
  }

  .bot-dropdown-header {
    padding: 12px 14px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.06);
    font-size: 11px;
    font-weight: 600;
    color: #787B84;
    text-transform: uppercase;
    letter-spacing: 0.5px;
  }

  .bot-dropdown-item {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    cursor: pointer;
    transition: all 0.15s;
    background: transparent;
    color: #fff;
  }

  .bot-dropdown-item:hover {
    background: rgba(190, 255, 29, 0.1);
  }

  .bot-dropdown-item.active {
    background: rgba(190, 255, 29, 0.15);
  }

  .bot-dropdown-item .bot-selector-icon {
    width: 28px;
    height: 28px;
  }

  .bot-dropdown-item .bot-selector-name {
    font-size: 13px;
  }

  .bot-dropdown-item .bot-selector-type {
    font-size: 10px;
  }

  .bot-dropdown-empty {
    padding: 20px;
    text-align: center;
    color: #787B84;
    font-size: 13px;
  }

  .bot-dropdown-link {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    padding: 12px;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    color: #BEFF1D;
    font-size: 13px;
    cursor: pointer;
    transition: all 0.15s;
    background: transparent;
    text-decoration: none;
  }

  .bot-dropdown-link:hover {
    background: rgba(190, 255, 29, 0.1);
    color: #BEFF1D;
  }

  /* Messages Area */
  .chat-messages {
    flex: 1;
    overflow-y: auto;
    padding: 28px;
    display: flex;
    flex-direction: column;
    gap: 20px;
    position: relative;
    z-index: 1;
  }

  .chat-messages::-webkit-scrollbar {
    width: 6px;
  }

  .chat-messages::-webkit-scrollbar-track {
    background: transparent;
  }

  .chat-messages::-webkit-scrollbar-thumb {
    background: rgba(255, 255, 255, 0.1);
    border-radius: 3px;
  }

  .chat-messages::-webkit-scrollbar-thumb:hover {
    background: rgba(255, 255, 255, 0.2);
  }

  /* Message Bubbles */
  .message-wrapper {
    display: flex;
    gap: 12px;
    animation: message-in 0.3s ease-out;
  }

  .message-wrapper.user {
    flex-direction: row-reverse;
  }

  @keyframes message-in {
    from {
      opacity: 0;
      transform: translateY(10px);
    }
    to {
      opacity: 1;
      transform: translateY(0);
    }
  }

  .message-avatar {
    width: 36px;
    height: 36px;
    border-radius: 12px;
    flex-shrink: 0;
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .message-avatar.bot {
    background: linear-gradient(135deg, rgba(190, 255, 29, 0.2) 0%, rgba(190, 255, 29, 0.05) 100%);
    border: 1px solid rgba(190, 255, 29, 0.2);
  }

  .message-avatar.user {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0.05) 100%);
    border: 1px solid rgba(255, 255, 255, 0.1);
  }

  .chat-message {
    max-width: 75%;
    padding: 14px 18px;
    border-radius: 18px;
    font-size: 14px;
    line-height: 1.6;
    position: relative;
  }

  .chat-message.user {
    background: linear-gradient(135deg, #BEFF1D 0%, #a8e619 100%);
    color: #1A1F2C;
    border-bottom-right-radius: 6px;
    font-weight: 500;
    box-shadow: 0 4px 15px rgba(190, 255, 29, 0.2);
  }

  .chat-message.bot {
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.1) 0%, rgba(255, 255, 255, 0.05) 100%);
    color: #E8E8E8;
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-bottom-left-radius: 6px;
    backdrop-filter: blur(10px);
  }

  /* Typing Indicator */
  .typing-indicator {
    display: flex;
    gap: 5px;
    padding: 8px 4px;
  }

  .typing-indicator span {
    width: 8px;
    height: 8px;
    background: linear-gradient(135deg, #BEFF1D 0%, #7ed321 100%);
    border-radius: 50%;
    animation: typing-bounce 1.4s infinite ease-in-out;
  }

  .typing-indicator span:nth-child(1) { animation-delay: 0s; }
  .typing-indicator span:nth-child(2) { animation-delay: 0.15s; }
  .typing-indicator span:nth-child(3) { animation-delay: 0.3s; }

  @keyframes typing-bounce {
    0%, 60%, 100% {
      transform: translateY(0);
      opacity: 0.4;
    }
    30% {
      transform: translateY(-8px);
      opacity: 1;
    }
  }

  /* Empty State / Welcome */
  .welcome-container {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    padding: 40px;
    position: relative;
    z-index: 1;
  }

  .welcome-icon {
    width: 100px;
    height: 100px;
    border-radius: 28px;
    background: linear-gradient(145deg, rgba(190, 255, 29, 0.15) 0%, rgba(190, 255, 29, 0.05) 100%);
    border: 1px solid rgba(190, 255, 29, 0.2);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 24px;
    position: relative;
    animation: float 4s ease-in-out infinite;
  }

  .welcome-icon::before {
    content: '';
    position: absolute;
    inset: -10px;
    border-radius: 34px;
    background: radial-gradient(circle, rgba(190, 255, 29, 0.1) 0%, transparent 70%);
    animation: pulse-ring 3s ease-in-out infinite;
  }

  @keyframes float {
    0%, 100% { transform: translateY(0); }
    50% { transform: translateY(-8px); }
  }

  @keyframes pulse-ring {
    0%, 100% { transform: scale(1); opacity: 0.5; }
    50% { transform: scale(1.1); opacity: 0.8; }
  }

  .welcome-title {
    font-size: 26px;
    font-weight: 700;
    margin-bottom: 12px;
    background: linear-gradient(135deg, #fff 0%, #BEFF1D 50%, #fff 100%);
    background-size: 200% auto;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    animation: gradient-shift 4s ease-in-out infinite;
  }

  @keyframes gradient-shift {
    0%, 100% { background-position: 0% center; }
    50% { background-position: 100% center; }
  }

  .welcome-subtitle {
    color: #787B84;
    font-size: 15px;
    text-align: center;
    max-width: 380px;
    line-height: 1.6;
    margin-bottom: 32px;
  }

  /* Suggestion Chips */
  .suggestions-container {
    display: flex;
    flex-direction: column;
    gap: 12px;
    width: 100%;
    max-width: 400px;
  }

  .suggestion-chip {
    display: flex;
    align-items: center;
    gap: 12px;
    padding: 14px 18px;
    background: linear-gradient(135deg, rgba(255, 255, 255, 0.05) 0%, rgba(255, 255, 255, 0.02) 100%);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 14px;
    color: #E8E8E8;
    font-size: 14px;
    cursor: pointer;
    transition: all 0.25s ease;
  }

  .suggestion-chip:hover {
    background: linear-gradient(135deg, rgba(190, 255, 29, 0.12) 0%, rgba(190, 255, 29, 0.05) 100%);
    border-color: rgba(190, 255, 29, 0.3);
    transform: translateX(6px);
    box-shadow: 0 4px 20px rgba(190, 255, 29, 0.1);
  }

  .suggestion-chip:hover .suggestion-icon {
    background: rgba(190, 255, 29, 0.2);
    color: #BEFF1D;
  }

  .suggestion-icon {
    width: 36px;
    height: 36px;
    border-radius: 10px;
    background: rgba(255, 255, 255, 0.06);
    display: flex;
    align-items: center;
    justify-content: center;
    color: #787B84;
    transition: all 0.25s ease;
  }

  /* Input Area */
  .chat-input-area {
    padding: 20px 28px 24px;
    border-top: 1px solid rgba(255, 255, 255, 0.06);
    display: flex;
    gap: 12px;
    position: relative;
    z-index: 1;
    background: linear-gradient(180deg, transparent 0%, rgba(0, 0, 0, 0.2) 100%);
  }

  .chat-input-wrapper {
    flex: 1;
    position: relative;
  }

  .chat-input {
    width: 100%;
    background: rgba(255, 255, 255, 0.04);
    border: 1px solid rgba(255, 255, 255, 0.08);
    border-radius: 16px;
    padding: 16px 20px;
    color: #fff;
    font-size: 14px;
    outline: none;
    transition: all 0.25s ease;
  }

  .chat-input:focus {
    background: rgba(255, 255, 255, 0.06);
    border-color: rgba(190, 255, 29, 0.4);
    box-shadow:
      0 0 0 3px rgba(190, 255, 29, 0.1),
      0 4px 20px rgba(190, 255, 29, 0.05);
  }

  .chat-input::placeholder {
    color: #5a5d66;
  }

  .chat-send-btn {
    width: 54px;
    height: 54px;
    border-radius: 16px;
    background: linear-gradient(135deg, #BEFF1D 0%, #9ed919 100%);
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 0;
    line-height: 1;
    cursor: pointer;
    transition: all 0.25s ease;
    box-shadow: 0 4px 15px rgba(190, 255, 29, 0.25);
    position: relative;
    overflow: hidden;
  }

  .chat-send-btn::before {
    content: '';
    position: absolute;
    inset: 0;
    background: linear-gradient(135deg, rgba(255,255,255,0.2) 0%, transparent 50%);
    opacity: 0;
    transition: opacity 0.25s;
  }

  .chat-send-btn:hover {
    transform: translateY(-2px) scale(1.02);
    box-shadow: 0 8px 25px rgba(190, 255, 29, 0.35);
  }

  .chat-send-btn:hover::before {
    opacity: 1;
  }

  .chat-send-btn:active {
    transform: translateY(0) scale(0.98);
  }

  .chat-send-btn:disabled {
    background: linear-gradient(135deg, #4a4d55 0%, #3a3d45 100%);
    box-shadow: none;
    cursor: not-allowed;
    transform: none;
  }

  .chat-send-btn:disabled::before {
    display: none;
  }

  /* Decorative Elements */
  .chat-decoration {
    position: absolute;
    width: 300px;
    height: 300px;
    border-radius: 50%;
    filter: blur(80px);
    pointer-events: none;
    opacity: 0.3;
  }

  .decoration-1 {
    bottom: -100px;
    right: -100px;
    background: rgba(190, 255, 29, 0.15);
  }

  .decoration-2 {
    top: -50px;
    left: -100px;
    background: rgba(126, 211, 33, 0.1);
  }

  /* Settings Modal Styles */
  .settings-modal .modal-content {
    background: linear-gradient(145deg, #1e2330 0%, #171b26 100%);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 20px;
  }

  .settings-modal .modal-header {
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    padding: 20px 24px;
  }

  .settings-modal .modal-title {
    color: #fff;
    font-weight: 600;
  }

  .settings-modal .modal-body {
    padding: 24px;
  }

  .settings-modal .form-label {
    color: #a0a3ab;
    font-size: 13px;
    font-weight: 500;
    margin-bottom: 8px;
  }

  .settings-modal .form-control,
  .settings-modal .form-select {
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 10px;
    color: #fff;
    padding: 12px 16px;
  }

  .settings-modal .form-control:focus,
  .settings-modal .form-select:focus {
    background: rgba(255, 255, 255, 0.08);
    border-color: rgba(190, 255, 29, 0.4);
    box-shadow: 0 0 0 3px rgba(190, 255, 29, 0.1);
    color: #fff;
  }

  .settings-modal .form-range {
    accent-color: #BEFF1D;
  }

  .settings-modal .btn-close {
    filter: invert(1);
    opacity: 0.6;
  }

  .settings-modal .modal-footer {
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    padding: 16px 24px;
  }

  .tool-checkbox {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
    background: rgba(255, 255, 255, 0.03);
    border-radius: 8px;
    margin-bottom: 8px;
    cursor: pointer;
    transition: all 0.2s;
  }

  .tool-checkbox:hover {
    background: rgba(190, 255, 29, 0.08);
  }

  .tool-checkbox input {
    accent-color: #BEFF1D;
    width: 18px;
    height: 18px;
  }

  .tool-checkbox label {
    color: #e0e0e0;
    font-size: 14px;
    cursor: pointer;
    flex: 1;
  }
`;

// Simple markdown renderer
const renderMarkdown = (text) => {
  if (!text) return '';

  let html = text
    .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
    .replace(/__(.+?)__/g, '<strong>$1</strong>')
    .replace(/\*(.+?)\*/g, '<em>$1</em>')
    .replace(/_(.+?)_/g, '<em>$1</em>')
    .replace(/\n/g, '<br/>')
    .replace(/^\* (.+)$/gm, '• $1');

  return html;
};

const Chat = () => {
  const { t } = useTranslation();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [conversationId, setConversationId] = useState(null);
  const [showSettings, setShowSettings] = useState(false);
  const [config, setConfig] = useState(null);
  const [models, setModels] = useState({});
  const [tools, setTools] = useState([]);
  const [bots, setBots] = useState([]);
  const [selectedBotId, setSelectedBotId] = useState(null);
  const [showBotDropdown, setShowBotDropdown] = useState(false);
  const messagesEndRef = useRef(null);
  const messagesContainerRef = useRef(null);
  const inputRef = useRef(null);
  const botBtnRef = useRef(null);
  const botDropdownRef = useRef(null);

  const scrollToBottom = () => {
    if (messagesContainerRef.current) {
      messagesContainerRef.current.scrollTop = messagesContainerRef.current.scrollHeight;
    }
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Load config, models, tools and bots on mount
  useEffect(() => {
    loadConfig();
    loadModels();
    loadTools();
    loadBots();
  }, []);

  const loadConfig = async () => {
    try {
      const response = await httpClient.get('/ai/config');
      setConfig(response);
    } catch (error) {
      console.error('Failed to load config:', error);
    }
  };

  const loadModels = async () => {
    try {
      const response = await httpClient.get('/ai/models');
      setModels(response);
    } catch (error) {
      console.error('Failed to load models:', error);
    }
  };

  const loadTools = async () => {
    try {
      const response = await httpClient.get('/ai/tools');
      setTools(Array.isArray(response) ? response : []);
    } catch (error) {
      console.error('Failed to load tools:', error);
      setTools([]);
    }
  };

  const loadBots = async () => {
    try {
      const response = await httpClient.get('/bots');
      setBots(Array.isArray(response) ? response : []);
    } catch (error) {
      console.error('Failed to load bots:', error);
      setBots([]);
    }
  };

  const selectedBot = bots.find(b => b.id === selectedBotId);

  const handleBotSelect = (botId) => {
    setSelectedBotId(botId);
    setShowBotDropdown(false);
    // Clear chat when switching bots
    setMessages([]);
    setConversationId(null);
  };

  // Bot dropdown outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      const inDropdown = botDropdownRef.current && botDropdownRef.current.contains(event.target);
      const inButton = botBtnRef.current && botBtnRef.current.contains(event.target);
      if (!inDropdown && !inButton) {
        setShowBotDropdown(false);
      }
    };

    if (showBotDropdown) {
      const timeoutId = setTimeout(() => {
        document.addEventListener('mousedown', handleClickOutside);
      }, 0);
      return () => {
        clearTimeout(timeoutId);
        document.removeEventListener('mousedown', handleClickOutside);
      };
    }
  }, [showBotDropdown]);

  // Get dropdown position
  const getBotDropdownPosition = () => {
    if (!botBtnRef.current) return { top: 0, left: 0 };
    const rect = botBtnRef.current.getBoundingClientRect();
    return {
      top: rect.bottom + 8,
      left: rect.left
    };
  };

  const saveConfig = async () => {
    try {
      await httpClient.put('/ai/config', config);
      setShowSettings(false);
    } catch (error) {
      console.error('Failed to save config:', error);
    }
  };

  const sendMessage = async (text) => {
    if (!text.trim() || isLoading) return;

    const userMessage = { role: 'user', content: text };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      let response;

      if (selectedBotId) {
        // Use selected bot's chat endpoint
        response = await httpClient.post(`/bots/${selectedBotId}/chat`, {
          message: text,
          conversation_id: conversationId || undefined
        });
      } else {
        // Use default AI chat endpoint
        response = await httpClient.post('/ai/chat', {
          message: text,
          conversation_id: conversationId || undefined
        });
      }

      if (response.conversation_id && !conversationId) {
        setConversationId(response.conversation_id);
      }

      const botMessage = {
        role: 'bot',
        content: response.response || response.message || t('chat.noResponse')
      };
      setMessages(prev => [...prev, botMessage]);
    } catch (error) {
      console.error('Chat error:', error);
      setMessages(prev => [...prev, {
        role: 'bot',
        content: t('chat.errorMessage')
      }]);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const clearChat = async () => {
    if (conversationId) {
      try {
        await httpClient.delete(`/ai/conversations/${conversationId}`);
      } catch (error) {
        console.error('Failed to delete conversation:', error);
      }
    }
    setMessages([]);
    setConversationId(null);
  };

  const toggleTool = (toolId) => {
    if (!config) return;
    const enabledTools = config.enabled_tools || [];
    if (enabledTools.includes(toolId)) {
      setConfig({
        ...config,
        enabled_tools: enabledTools.filter(id => id !== toolId)
      });
    } else {
      setConfig({
        ...config,
        enabled_tools: [...enabledTools, toolId]
      });
    }
  };

  const suggestions = [
    { icon: 'solar:chart-2-linear', text: t('chat.suggestions.callStats') },
    { icon: 'solar:user-check-linear', text: t('chat.suggestions.bestOperator') },
    { icon: 'solar:question-circle-linear', text: t('chat.suggestions.howCanHelp') },
  ];

  return (
    <>
      <style>{styles}</style>

      <div className="chat-page">
        <Row>
          <Col xs={12}>
            <div className="page-title-box">
              <div>
                <ol className="breadcrumb mb-0">
                  <li className="breadcrumb-item">
                    <Link to="/dashboards">{t('breadcrumb.dashboard')}</Link>
                  </li>
                  <div className="mx-1" style={{ height: 24 }}>
                    <IconifyIcon icon="bx:chevron-right" height={16} width={16} />
                  </div>
                  <li className="breadcrumb-item active">{t('breadcrumb.chat', 'AI Chat')}</li>
                </ol>
              </div>
            </div>
          </Col>
        </Row>

        <Row>
          <Col lg={9} xl={8} className="mx-auto">
            <div className="chat-container">
              {/* Decorative Elements */}
              <div className="chat-decoration decoration-1"></div>
              <div className="chat-decoration decoration-2"></div>

              {/* Header */}
              <div className="chat-header">
                <div className="chat-header-left">
                  {/* Bot Selector Button */}
                  <div
                    ref={botBtnRef}
                    className="bot-selector-btn"
                    onClick={() => setShowBotDropdown(!showBotDropdown)}
                  >
                    <div className={`bot-selector-icon ${!selectedBotId ? 'default' : ''}`}>
                      <IconifyIcon
                        icon={selectedBot?.icon ? `solar:${selectedBot.icon}-bold` : 'solar:atom-bold'}
                        height={18}
                        style={{ color: '#1A1F2C' }}
                      />
                    </div>
                    <div className="bot-selector-info">
                      <div className="bot-selector-name">
                        {selectedBot?.name || config?.bot_name || t('chat.headerTitle')}
                      </div>
                      <div className="bot-selector-type">
                        {selectedBotId ? t('chat.customBot', 'Custom Bot') : t('chat.defaultAI', 'Default AI')}
                      </div>
                    </div>
                    <IconifyIcon
                      icon="solar:alt-arrow-down-linear"
                      height={16}
                      className={`bot-selector-arrow ${showBotDropdown ? 'open' : ''}`}
                    />
                  </div>
                </div>
                <div className="chat-header-actions">
                  {!selectedBotId && (
                    <div className="header-action-btn" onClick={() => setShowSettings(true)} title={t('chat.settings', 'Sozlamalar')}>
                      <IconifyIcon icon="solar:settings-linear" height={18} />
                    </div>
                  )}
                  <div className="header-action-btn" onClick={clearChat} title={t('chat.clearChat')}>
                    <IconifyIcon icon="solar:refresh-linear" height={18} />
                  </div>
                </div>
              </div>

              {/* Messages or Welcome */}
              {messages.length === 0 ? (
                <div className="welcome-container">
                  <div className="welcome-icon">
                    <IconifyIcon icon="solar:magic-stick-3-bold" height={44} style={{ color: '#BEFF1D' }} />
                  </div>
                  <h2 className="welcome-title">{t('chat.welcomeTitle')}</h2>
                  <p className="welcome-subtitle">
                    {t('chat.welcomeSubtitle')}
                  </p>
                  <div className="suggestions-container">
                    {suggestions.map((suggestion, index) => (
                      <div
                        key={index}
                        className="suggestion-chip"
                        onClick={() => sendMessage(suggestion.text)}
                      >
                        <div className="suggestion-icon">
                          <IconifyIcon icon={suggestion.icon} height={18} />
                        </div>
                        <span>{suggestion.text}</span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="chat-messages" ref={messagesContainerRef}>
                  {messages.map((message, index) => (
                    <div key={index} className={`message-wrapper ${message.role}`}>
                      <div className={`message-avatar ${message.role}`}>
                        <IconifyIcon
                          icon={message.role === 'bot' ? 'solar:atom-bold' : 'solar:user-rounded-bold'}
                          height={18}
                          style={{ color: message.role === 'bot' ? '#BEFF1D' : '#787B84' }}
                        />
                      </div>
                      <div
                        className={`chat-message ${message.role}`}
                        dangerouslySetInnerHTML={{ __html: renderMarkdown(message.content) }}
                      />
                    </div>
                  ))}
                  {isLoading && (
                    <div className="message-wrapper bot">
                      <div className="message-avatar bot">
                        <IconifyIcon icon="solar:atom-bold" height={18} style={{ color: '#BEFF1D' }} />
                      </div>
                      <div className="chat-message bot">
                        <div className="typing-indicator">
                          <span></span>
                          <span></span>
                          <span></span>
                        </div>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </div>
              )}

              {/* Input Area */}
              <div className="chat-input-area">
                <div className="chat-input-wrapper">
                  <input
                    ref={inputRef}
                    type="text"
                    className="chat-input"
                    placeholder={t('chat.placeholder')}
                    value={input}
                    onChange={(e) => setInput(e.target.value)}
                    onKeyPress={handleKeyPress}
                    disabled={isLoading}
                  />
                </div>
                <button
                  className="chat-send-btn"
                  onClick={() => sendMessage(input)}
                  disabled={!input.trim() || isLoading}
                >
                  <IconifyIcon icon="solar:arrow-up-bold" width={22} height={22} style={{ color: '#1A1F2C', display: 'block', position: 'relative', zIndex: 1 }} />
                </button>
              </div>
            </div>
          </Col>
        </Row>
      </div>

      {/* Settings Modal */}
      <Modal
        show={showSettings}
        onHide={() => setShowSettings(false)}
        className="settings-modal"
        centered
        size="lg"
      >
        <Modal.Header closeButton>
          <Modal.Title>
            <IconifyIcon icon="solar:settings-bold" height={24} style={{ marginRight: 10, color: '#BEFF1D' }} />
            {t('chat.settingsTitle', 'AI Sozlamalari')}
          </Modal.Title>
        </Modal.Header>
        <Modal.Body>
          {config && (
            <Row>
              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>{t('chat.botName', 'Bot nomi')}</Form.Label>
                  <Form.Control
                    type="text"
                    value={config.bot_name || ''}
                    onChange={(e) => setConfig({ ...config, bot_name: e.target.value })}
                  />
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>{t('chat.provider', 'Provider')}</Form.Label>
                  <Form.Select
                    value={config.provider || 'gemini'}
                    onChange={(e) => setConfig({ ...config, provider: e.target.value })}
                  >
                    <option value="gemini">Google Gemini</option>
                    <option value="openai">OpenAI</option>
                  </Form.Select>
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>{t('chat.model', 'Model')}</Form.Label>
                  <Form.Select
                    value={config.model || ''}
                    onChange={(e) => setConfig({ ...config, model: e.target.value })}
                  >
                    {models[config.provider]?.map(model => (
                      <option key={model.id} value={model.id}>
                        {model.name} - {model.description}
                      </option>
                    ))}
                  </Form.Select>
                </Form.Group>

                <Form.Group className="mb-3">
                  <Form.Label>
                    {t('chat.temperature', 'Temperature')}: {config.temperature}
                  </Form.Label>
                  <Form.Range
                    min={0}
                    max={1}
                    step={0.1}
                    value={config.temperature || 0.4}
                    onChange={(e) => setConfig({ ...config, temperature: parseFloat(e.target.value) })}
                  />
                  <div className="d-flex justify-content-between" style={{ fontSize: 12, color: '#787B84' }}>
                    <span>{t('chat.precise', 'Aniq')}</span>
                    <span>{t('chat.creative', 'Ijodiy')}</span>
                  </div>
                </Form.Group>
              </Col>

              <Col md={6}>
                <Form.Group className="mb-3">
                  <Form.Label>{t('chat.enabledTools', 'Yoqilgan Tools')}</Form.Label>
                  {(tools || []).map(tool => (
                    <div key={tool.id} className="tool-checkbox">
                      <input
                        type="checkbox"
                        id={`tool-${tool.id}`}
                        checked={(config?.enabled_tools || []).includes(tool.id)}
                        onChange={() => toggleTool(tool.id)}
                      />
                      <label htmlFor={`tool-${tool.id}`}>{tool.description}</label>
                    </div>
                  ))}
                </Form.Group>
              </Col>

              <Col xs={12}>
                <Form.Group className="mb-3">
                  <Form.Label>{t('chat.systemPrompt', 'System Prompt')}</Form.Label>
                  <Form.Control
                    as="textarea"
                    rows={5}
                    value={config.system_prompt || ''}
                    onChange={(e) => setConfig({ ...config, system_prompt: e.target.value })}
                    placeholder={t('chat.systemPromptPlaceholder', 'AI ning xulq-atvorini belgilovchi ko\'rsatmalar...')}
                  />
                </Form.Group>
              </Col>
            </Row>
          )}
        </Modal.Body>
        <Modal.Footer>
          <Button variant="secondary" onClick={() => setShowSettings(false)}>
            {t('common.cancel', 'Bekor qilish')}
          </Button>
          <Button
            variant="primary"
            onClick={saveConfig}
            style={{ background: 'linear-gradient(135deg, #BEFF1D 0%, #9ed919 100%)', border: 'none', color: '#1A1F2C' }}
          >
            {t('common.save', 'Saqlash')}
          </Button>
        </Modal.Footer>
      </Modal>

      {/* Bot Selector Dropdown - position: fixed */}
      {showBotDropdown && (
        <div
          ref={botDropdownRef}
          className="bot-dropdown-fixed"
          style={{
            position: 'fixed',
            top: getBotDropdownPosition().top,
            left: getBotDropdownPosition().left,
            zIndex: 9999,
            minWidth: 220,
            background: '#1A1F2C',
            border: '1px solid rgba(255, 255, 255, 0.1)',
            borderRadius: 12,
            boxShadow: '0 10px 40px rgba(0, 0, 0, 0.4)',
            overflow: 'hidden'
          }}
        >
          <div className="bot-dropdown-header">{t('chat.selectBot', 'Bot tanlang')}</div>

          {/* Default AI Option */}
          <div
            className={`bot-dropdown-item ${!selectedBotId ? 'active' : ''}`}
            onClick={() => handleBotSelect(null)}
          >
            <div className="bot-selector-icon default">
              <IconifyIcon icon="solar:atom-bold" height={14} style={{ color: '#fff' }} />
            </div>
            <div className="bot-selector-info">
              <div className="bot-selector-name">{config?.bot_name || 'Xanavi AI'}</div>
              <div className="bot-selector-type">{t('chat.defaultAI', 'Default AI')}</div>
            </div>
          </div>

          {/* User's Bots */}
          {bots.length > 0 ? (
            bots.map(bot => (
              <div
                key={bot.id}
                className={`bot-dropdown-item ${selectedBotId === bot.id ? 'active' : ''}`}
                onClick={() => handleBotSelect(bot.id)}
              >
                <div className="bot-selector-icon">
                  <IconifyIcon
                    icon={`solar:${bot.icon || 'bot'}-bold`}
                    height={14}
                    style={{ color: '#1A1F2C' }}
                  />
                </div>
                <div className="bot-selector-info">
                  <div className="bot-selector-name">{bot.name}</div>
                  <div className="bot-selector-type">
                    {bot.status === 'published' ? t('chat.published', 'Published') : t('chat.draft', 'Draft')}
                  </div>
                </div>
              </div>
            ))
          ) : null}

          {/* Link to AI Builder */}
          <Link
            to="/ai-builder"
            className="bot-dropdown-link"
            onClick={() => setShowBotDropdown(false)}
          >
            <IconifyIcon icon="solar:add-circle-linear" height={16} />
            {t('chat.createBot', 'Yangi bot yaratish')}
          </Link>
        </div>
      )}
    </>
  );
};

export default Chat;
