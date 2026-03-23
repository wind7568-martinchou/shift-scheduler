import { useState } from 'react';
import { LayoutDashboard, Users as UsersIcon, CalendarDays, Calendar as CalendarIcon } from 'lucide-react';
import Dashboard from './pages/Dashboard';
import Users from './pages/Users';
import Holidays from './pages/Holidays';
import CalendarView from './pages/CalendarView';
import Settings from './pages/Settings';
import { Settings as SettingsIcon } from 'lucide-react';

export default function App() {
  const [view, setView] = useState('dashboard');

  return (
    <div className="app-container">
      {/* Sidebar */}
      <div className="sidebar">
        <h2 style={{ color: 'var(--accent-color)' }}>⏱️ Shift Scheduler</h2>
        <div style={{ padding: '0 0.5rem', display: 'flex', flexDirection: 'column', gap: '0.2rem' }}>
          <a
            href="#"
            className={`nav-link ${view === 'dashboard' ? 'active' : ''}`}
            onClick={(e) => { e.preventDefault(); setView('dashboard'); }}
          >
            <LayoutDashboard size={18} /> 排班總覽
          </a>
          <a
            href="#"
            className={`nav-link ${view === 'users' ? 'active' : ''}`}
            onClick={(e) => { e.preventDefault(); setView('users'); }}
          >
            <UsersIcon size={18} /> 人員管理
          </a>
          <a
            href="#"
            className={`nav-link ${view === 'calendar-view' ? 'active' : ''}`}
            onClick={(e) => { e.preventDefault(); setView('calendar-view'); }}
          >
            <CalendarIcon size={18} /> 行事曆檢視
          </a>
          <a
            href="#"
            className={`nav-link ${view === 'holidays' ? 'active' : ''}`}
            onClick={(e) => { e.preventDefault(); setView('holidays'); }}
          >
            <CalendarDays size={18} /> 假日設定
          </a>
          <a
            href="#"
            className={`nav-link ${view === 'settings' ? 'active' : ''}`}
            onClick={(e) => { e.preventDefault(); setView('settings'); }}
          >
            <SettingsIcon size={18} /> 排班設定
          </a>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="main-content">
        <div style={{ maxWidth: '1200px', margin: '0 auto' }}>
          {view === 'dashboard' && <Dashboard />}
          {view === 'users' && <Users />}
          {view === 'calendar-view' && <CalendarView />}
          {view === 'holidays' && <Holidays />}
          {view === 'settings' && <Settings />}
        </div>
      </div>
    </div>
  );
}
