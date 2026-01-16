import { useState } from 'react';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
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
        <IconifyIcon
          icon="fluent:bot-sparkle-24-filled"
          width={28}
          height={28}
          className="ai-icon"
        />
      </div>
    </button>
  );
};

export default ChatButton;
