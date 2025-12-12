import { useState, useRef, useEffect } from 'react';
import { Col, Row, Card, Form, Button, Spinner } from 'react-bootstrap';
import { Link } from 'react-router-dom';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import { useTranslation } from 'react-i18next';

const styles = `
  .chat-container {
    height: calc(100vh - 200px);
    min-height: 500px;
    display: flex;
    flex-direction: column;
    background: linear-gradient(135deg, rgba(26, 31, 44, 0.65) 0%, rgba(26, 31, 44, 0.53) 100%);
    backdrop-filter: blur(7.5px);
    border-radius: 24px;
    border: 1px solid rgba(255, 255, 255, 0.08);
    overflow: hidden;
  }

  .chat-header {
    padding: 20px 24px;
    border-bottom: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    align-items: center;
    gap: 12px;
  }

  .chat-header-avatar {
    width: 48px;
    height: 48px;
    border-radius: 16px;
    background: linear-gradient(135deg, #BEFF1D 0%, #8BC34A 100%);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .chat-header-info h5 {
    margin: 0;
    font-weight: 600;
  }

  .chat-header-info span {
    color: #787B84;
    font-size: 13px;
  }

  .chat-messages {
    flex: 1;
    overflow-y: auto;
    padding: 24px;
    display: flex;
    flex-direction: column;
    gap: 16px;
  }

  .chat-message {
    max-width: 80%;
    padding: 14px 18px;
    border-radius: 16px;
    font-size: 14px;
    line-height: 1.5;
  }

  .chat-message.user {
    align-self: flex-end;
    background: #BEFF1D;
    color: #1A1F2C;
    border-bottom-right-radius: 4px;
  }

  .chat-message.bot {
    align-self: flex-start;
    background: rgba(255, 255, 255, 0.08);
    color: #fff;
    border-bottom-left-radius: 4px;
  }

  .chat-message.bot .typing {
    display: flex;
    gap: 4px;
  }

  .chat-message.bot .typing span {
    width: 8px;
    height: 8px;
    background: #787B84;
    border-radius: 50%;
    animation: typing 1.4s infinite;
  }

  .chat-message.bot .typing span:nth-child(2) {
    animation-delay: 0.2s;
  }

  .chat-message.bot .typing span:nth-child(3) {
    animation-delay: 0.4s;
  }

  @keyframes typing {
    0%, 60%, 100% { transform: translateY(0); }
    30% { transform: translateY(-4px); }
  }

  .chat-input-area {
    padding: 20px 24px;
    border-top: 1px solid rgba(255, 255, 255, 0.08);
    display: flex;
    gap: 12px;
  }

  .chat-input {
    flex: 1;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 16px;
    padding: 14px 20px;
    color: #fff;
    font-size: 14px;
    outline: none;
    transition: all 0.2s;
  }

  .chat-input:focus {
    border-color: #BEFF1D;
    background: rgba(255, 255, 255, 0.08);
  }

  .chat-input::placeholder {
    color: #787B84;
  }

  .chat-send-btn {
    width: 52px;
    height: 52px;
    border-radius: 16px;
    background: #BEFF1D;
    border: none;
    display: flex;
    align-items: center;
    justify-content: center;
    cursor: pointer;
    transition: all 0.2s;
  }

  .chat-send-btn:hover {
    background: #a8e619;
    transform: scale(1.05);
  }

  .chat-send-btn:disabled {
    background: #787B84;
    cursor: not-allowed;
    transform: none;
  }

  .empty-chat {
    flex: 1;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    color: #787B84;
    gap: 16px;
  }

  .empty-chat-icon {
    width: 80px;
    height: 80px;
    border-radius: 24px;
    background: rgba(190, 255, 29, 0.1);
    display: flex;
    align-items: center;
    justify-content: center;
  }

  .suggestion-chips {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    justify-content: center;
    margin-top: 16px;
  }

  .suggestion-chip {
    padding: 10px 16px;
    background: rgba(255, 255, 255, 0.05);
    border: 1px solid rgba(255, 255, 255, 0.1);
    border-radius: 20px;
    color: #fff;
    font-size: 13px;
    cursor: pointer;
    transition: all 0.2s;
  }

  .suggestion-chip:hover {
    background: rgba(190, 255, 29, 0.1);
    border-color: #BEFF1D;
  }
`;

// Dify API configuration
const DIFY_API_URL = import.meta.env.VITE_DIFY_API_URL || 'http://localhost/v1';
const DIFY_API_KEY = import.meta.env.VITE_DIFY_API_KEY || 'app-qmzvbAWc6Sy5qIkYyvMrGEPx';

const Chat = () => {
  const { t } = useTranslation();
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages]);

  const sendMessage = async (text) => {
    if (!text.trim() || isLoading) return;

    const userMessage = { role: 'user', content: text };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);

    try {
      // For demo - simulate bot response
      // Replace with actual Dify API call when API key is set
      if (!DIFY_API_KEY) {
        // Demo mode
        await new Promise(resolve => setTimeout(resolve, 1500));
        const botMessage = {
          role: 'bot',
          content: getDemoResponse(text)
        };
        setMessages(prev => [...prev, botMessage]);
      } else {
        // Real Dify API call
        const response = await fetch(`${DIFY_API_URL}/chat-messages`, {
          method: 'POST',
          headers: {
            'Authorization': `Bearer ${DIFY_API_KEY}`,
            'Content-Type': 'application/json'
          },
          body: JSON.stringify({
            inputs: {},
            query: text,
            response_mode: 'blocking',
            user: 'user-' + Date.now()
          })
        });

        const data = await response.json();
        const botMessage = {
          role: 'bot',
          content: data.answer || 'Kechirasiz, javob ololmadim.'
        };
        setMessages(prev => [...prev, botMessage]);
      }
    } catch (error) {
      console.error('Chat error:', error);
      setMessages(prev => [...prev, {
        role: 'bot',
        content: 'Xatolik yuz berdi. Iltimos qayta urinib ko\'ring.'
      }]);
    } finally {
      setIsLoading(false);
      inputRef.current?.focus();
    }
  };

  const getDemoResponse = (query) => {
    const q = query.toLowerCase();
    if (q.includes('salom') || q.includes('hello') || q.includes('hi')) {
      return 'Salom! Men Xanavi AI assistantiman. Sizga qanday yordam bera olaman?';
    }
    if (q.includes('call') || q.includes('qo\'ng\'iroq')) {
      return 'Call\'lar bo\'yicha statistikani Dashboard sahifasida ko\'rishingiz mumkin. Bugun jami 127 ta call qayd etilgan.';
    }
    if (q.includes('operator')) {
      return 'Operators sahifasida barcha operatorlar ro\'yxati va ularning ko\'rsatkichlari mavjud.';
    }
    if (q.includes('narx') || q.includes('price')) {
      return 'Narxlar haqida ma\'lumot olish uchun Billing sahifasiga o\'ting.';
    }
    return 'Rahmat savolingiz uchun! Men hozircha demo rejimda ishlayman. Dify API ulanganda to\'liq javob bera olaman.';
  };

  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage(input);
    }
  };

  const suggestions = [
    'Bugungi call statistikasi',
    'Eng yaxshi operator kim?',
    'Qanday yordam bera olasiz?'
  ];

  return (
    <>
      <style>{styles}</style>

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
        <Col lg={8} className="mx-auto">
          <div className="chat-container">
            {/* Header */}
            <div className="chat-header">
              <div className="chat-header-avatar">
                <IconifyIcon icon="solar:bot-linear" height={28} style={{ color: '#1A1F2C' }} />
              </div>
              <div className="chat-header-info">
                <h5>Xanavi Assistant</h5>
                <span>
                  <span style={{ color: '#22c55e', marginRight: 6 }}>●</span>
                  Online
                </span>
              </div>
            </div>

            {/* Messages */}
            <div className="chat-messages">
              {messages.length === 0 ? (
                <div className="empty-chat">
                  <div className="empty-chat-icon">
                    <IconifyIcon icon="solar:chat-round-dots-linear" height={40} style={{ color: '#BEFF1D' }} />
                  </div>
                  <h5>Xanavi AI Assistant</h5>
                  <p style={{ textAlign: 'center', maxWidth: 400 }}>
                    Men sizga CRM tizimi, call'lar va operatorlar haqida ma'lumot berishim mumkin.
                  </p>
                  <div className="suggestion-chips">
                    {suggestions.map((suggestion, index) => (
                      <div
                        key={index}
                        className="suggestion-chip"
                        onClick={() => sendMessage(suggestion)}
                      >
                        {suggestion}
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <>
                  {messages.map((message, index) => (
                    <div key={index} className={`chat-message ${message.role}`}>
                      {message.content}
                    </div>
                  ))}
                  {isLoading && (
                    <div className="chat-message bot">
                      <div className="typing">
                        <span></span>
                        <span></span>
                        <span></span>
                      </div>
                    </div>
                  )}
                  <div ref={messagesEndRef} />
                </>
              )}
            </div>

            {/* Input */}
            <div className="chat-input-area">
              <input
                ref={inputRef}
                type="text"
                className="chat-input"
                placeholder="Xabar yozing..."
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyPress={handleKeyPress}
                disabled={isLoading}
              />
              <button
                className="chat-send-btn"
                onClick={() => sendMessage(input)}
                disabled={!input.trim() || isLoading}
              >
                <IconifyIcon icon="solar:plain-linear" height={24} style={{ color: '#1A1F2C' }} />
              </button>
            </div>
          </div>
        </Col>
      </Row>
    </>
  );
};

export default Chat;
