import { useState, useRef, useEffect } from 'react';
import { Form, Button, Spinner } from 'react-bootstrap';
import { useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import axios from 'axios';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import './ChatModal.css';

const ChatModal = ({ show, onHide }) => {
  const navigate = useNavigate();
  const { t } = useTranslation();
  const [messages, setMessages] = useState([
    {
      id: 1,
      type: 'bot',
      text: t('chat.welcome'),
      timestamp: new Date()
    }
  ]);
  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const chatRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  // Close on click outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (chatRef.current && !chatRef.current.contains(event.target)) {
        // Check if click is on the chat button
        const chatButton = document.querySelector('.chat-button');
        if (chatButton && chatButton.contains(event.target)) {
          return;
        }
        onHide();
      }
    };

    if (show) {
      document.addEventListener('mousedown', handleClickOutside);
    }

    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [show, onHide]);

  // Close on Escape key
  useEffect(() => {
    const handleEscape = (event) => {
      if (event.key === 'Escape' && show) {
        onHide();
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [show, onHide]);

  const handleSend = async () => {
    if (!inputValue.trim() || isLoading) return;

    const userMessage = {
      id: Date.now(),
      type: 'user',
      text: inputValue,
      timestamp: new Date()
    };

    setMessages(prev => [...prev, userMessage]);
    setInputValue('');
    setIsLoading(true);

    try {
      // Get auth token from localStorage (same way as httpClient)
      const authDataStr = localStorage.getItem('_DARKONE_AUTH_KEY_');
      if (!authDataStr) {
        throw new Error('Not authenticated. Please login again.');
      }

      const authData = JSON.parse(authDataStr);
      const token = authData.token;

      if (!token) {
        throw new Error('No auth token found. Please login again.');
      }

      // Call backend API
      const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8000/api';
      const response = await axios.post(
        `${API_URL}/chat`,
        { message: inputValue },
        {
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        }
      );

      // Add bot response
      const botMessage = {
        id: Date.now() + 1,
        type: 'bot',
        text: response.data.response,
        timestamp: new Date(),
        data: response.data.data, // Optional: store raw data
        filters: response.data.filters // Store filters for dashboard navigation
      };

      setMessages(prev => [...prev, botMessage]);
    } catch (error) {
      console.error('Chat error:', error);

      // Add error message
      const errorMessage = {
        id: Date.now() + 1,
        type: 'bot',
        text: `Ошибка: ${error.response?.data?.detail || error.message || 'Не удалось получить ответ'}`,
        timestamp: new Date()
      };

      setMessages(prev => [...prev, errorMessage]);
    } finally {
      setIsLoading(false);
    }
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleSuggestionClick = (suggestion) => {
    setInputValue(suggestion);
  };

  // Navigate to dashboard with filters
  const handleViewInDashboard = (filters) => {
    if (!filters || !filters.is_filterable) return;

    const params = new URLSearchParams();

    // Add operator filter (using search param)
    if (filters.operator_name) {
      params.set('search', filters.operator_name);
    }

    // Add time filter
    if (filters.time_filter) {
      params.set('time_filter', filters.time_filter);

      // If custom range, add dates (convert to Unix timestamps for frontend)
      if (filters.time_filter === 'custom' && filters.start_date && filters.end_date) {
        const startTimestamp = Math.floor(new Date(filters.start_date).getTime() / 1000);
        const endTimestamp = Math.floor(new Date(filters.end_date).getTime() / 1000);
        params.set('start_date', startTimestamp);
        params.set('end_date', endTimestamp);
      }
    }

    // Add column filter if single column
    if (filters.column_name) {
      params.set('columns', filters.column_name);
    }

    // Navigate to dashboard
    const url = `/dashboards?${params.toString()}`;
    console.log('📊 Navigating to:', url);
    navigate(url);
    onHide(); // Close chat
  };

  // Convert markdown to HTML
  const parseMarkdown = (text) => {
    if (!text) return '';

    let html = text
      // Bold: **text** or __text__
      .replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>')
      .replace(/__(.+?)__/g, '<strong>$1</strong>')
      // Bullet points: • text
      .replace(/^•\s+(.+)$/gm, '<div class="bullet-point">• $1</div>')
      // Line breaks
      .replace(/\n/g, '<br />');

    return html;
  };

  // Example suggestions
  const suggestions = [
    "Как дела у Асадбека на этой неделе?",
    "Кто лучший оператор за месяц?",
    "Сколько звонков сегодня?"
  ];

  if (!show) return null;

  return (
    <div className={`chat-widget ${show ? 'show' : ''}`} ref={chatRef}>
      {/* Header */}
      <div className="chat-header">
        <div className="chat-title">
          {t('chat.title')}
        </div>
        <button className="chat-close-btn" onClick={onHide}>
          <IconifyIcon icon="mdi:close" width={20} height={20} />
        </button>
      </div>

      {/* Body - Messages Area */}
      <div className="chat-body">
        <div className="messages-container">
          {messages.map((message) => (
            <div key={message.id} className={`message ${message.type}`}>
              <div className="message-bubble">
                {/* Speaker label */}
                <div className="speaker-label">
                  {message.type === 'user' ? t('chat.user') : t('chat.assistant')}
                </div>

                {/* Message text */}
                <div
                  className="message-text"
                  dangerouslySetInnerHTML={{ __html: parseMarkdown(message.text) }}
                />

                {/* View in Dashboard button for filterable queries */}
                {message.type === 'bot' && message.filters?.is_filterable && (
                  <button
                    className="view-dashboard-btn"
                    onClick={() => handleViewInDashboard(message.filters)}
                  >
                    <IconifyIcon icon="solar:chart-2-bold-duotone" width={18} height={18} />
                    {t('chat.viewInDashboard')}
                  </button>
                )}

                {/* Timestamp */}
                <div className="message-time">
                  {message.timestamp.toLocaleTimeString('ru-RU', {
                    hour: '2-digit',
                    minute: '2-digit'
                  })}
                </div>
              </div>
            </div>
          ))}

          {isLoading && (
            <div className="message bot">
              <div className="message-bubble">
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

        {messages.length === 1 && (
          <div className="suggestions">
            <p className="suggestions-title">Попробуйте спросить:</p>
            {suggestions.map((suggestion, index) => (
              <button
                key={index}
                className="suggestion-chip"
                onClick={() => handleSuggestionClick(suggestion)}
              >
                {suggestion}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Footer - Input Area */}
      <div className="chat-footer">
        <Form.Control
          as="textarea"
          rows={1}
          placeholder={t('chat.placeholder')}
          value={inputValue}
          onChange={(e) => setInputValue(e.target.value)}
          onKeyPress={handleKeyPress}
          disabled={isLoading}
          className="chat-input"
        />
        <Button
          variant="primary"
          onClick={handleSend}
          disabled={isLoading || !inputValue.trim()}
          className="send-button"
        >
          {isLoading ? (
            <Spinner animation="border" size="sm" />
          ) : (
            <IconifyIcon icon="solar:plain-bold" width={20} height={20} />
          )}
        </Button>
      </div>
    </div>
  );
};

export default ChatModal;
