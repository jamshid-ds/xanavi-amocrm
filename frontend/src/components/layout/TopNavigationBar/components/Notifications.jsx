import { notificationsData } from '@/assets/data/topbar';
import IconifyIcon from '@/components/wrapper/IconifyIcon';
import SimplebarReactClient from '@/components/wrapper/SimplebarReactClient';
import { Col, Dropdown, DropdownItem, DropdownMenu, DropdownToggle, Row } from 'react-bootstrap';
import { Link } from 'react-router-dom';
const NotificationItem = ({
  from,
  content,
  icon
}) => {
  return <DropdownItem className="py-3 border-bottom text-wrap">
      <div className="d-flex">
        <div className="flex-shrink-0">
          {icon ? <img src={icon} className="img-fluid me-2 avatar-sm rounded-circle" alt="avatar-1" /> : <div className="avatar-sm me-2">
              <span className="avatar-title bg-soft-info text-info fs-20 rounded-circle">{from.charAt(0).toUpperCase()}</span>
            </div>}
        </div>
        <div className="flex-grow-1">
          <span className="mb-0 fw-semibold">{from}</span>
          <span className="mb-0 text-wrap">{content}</span>
        </div>
      </div>
    </DropdownItem>;
};
const Notifications = () => {
  const notificationList = notificationsData;
  return <div className="topbar-item">
      <button type="button" className="topbar-button position-relative" style={{ cursor: 'default' }}>
        <svg xmlns="http://www.w3.org/2000/svg" width="26" height="25" viewBox="67 64 26 24.375" fill="none">
          <path d="M80.0029 64C78.9754 64 78.1453 64.8379 78.1453 65.875V66.0625C73.9078 66.9297 70.7151 70.7148 70.7151 75.25V76.5215C70.7151 79.3398 69.7631 82.0762 68.0217 84.2793L67.4528 84.9941C67.1567 85.3633 67 85.8203 67 86.2949C67 87.4434 67.923 88.375 69.0607 88.375H90.9393C92.077 88.375 93 87.4434 93 86.2949C93 85.8203 92.8433 85.3633 92.5472 84.9941L91.9783 84.2793C90.2427 82.0762 89.2907 79.3398 89.2907 76.5215V75.25C89.2907 70.7148 86.098 66.9297 81.8605 66.0625V65.875C81.8605 64.8379 81.0304 64 80.0029 64Z" fill="white"/>
        </svg>
        <span className="position-absolute topbar-badge fs-10 translate-middle badge bg-danger rounded-pill">
          5<span className="visually-hidden">unread messages</span>
        </span>
      </button>
    </div>;
};
export default Notifications;