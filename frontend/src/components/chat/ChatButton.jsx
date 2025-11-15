import { useState } from 'react';
import './ChatButton.css';

const ChatButton = ({ onClick }) => {
  const [isHovered, setIsHovered] = useState(false);

  return (
    <button
      className={`chat-button ${isHovered ? 'hovered' : ''}`}
      onClick={onClick}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
      aria-label="Открыть чат"
    >
      <div className="ai-icon-container">
        <img
          src="/aicon.png"
          alt="AI Chat"
          className="ai-icon"
        />
      </div>
    </button>
  );
};

export default ChatButton;
