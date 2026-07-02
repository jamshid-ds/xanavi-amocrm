import { NavLink, Outlet } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Icon } from '@iconify/react';
import './TeamLayout.scss';

const TEAM_TABS = [
  { to: '/team', label: 'team_dashboard', icon: 'solar:chart-square-bold', end: true },
  { to: '/team/operators', label: 'operators', icon: 'solar:user-id-bold' },
  { to: '/team/assign-training', label: 'assign_training', icon: 'solar:clipboard-add-bold' },
  { to: '/team/progress', label: 'team_progress', icon: 'solar:graph-up-bold' },
  { to: '/team/recommendations', label: 'recommendations', icon: 'solar:lightbulb-bolt-bold' },
];

export default function TeamLayout() {
  const { t } = useTranslation();

  return (
    <div className="team-layout">
      <nav className="team-tabs">
        {TEAM_TABS.map(tab => (
          <NavLink
            key={tab.to}
            to={tab.to}
            end={tab.end}
            className={({ isActive }) => `team-tab ${isActive ? 'active' : ''}`}
          >
            <Icon icon={tab.icon} width={16} />
            <span>{t(tab.label)}</span>
          </NavLink>
        ))}
      </nav>
      <Outlet />
    </div>
  );
}
