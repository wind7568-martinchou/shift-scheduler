import { useState, useEffect } from 'react';
import { Save, Settings as SettingsIcon } from 'lucide-react';
import api from '../api';

export default function Settings() {
  const [settings, setSettings] = useState({
    max_leave_per_group_per_day: 1,
    lny_leave_days: 2,
    lny_leave_weekday: 3,
    long_holiday_leave_weekday: 3,
    long_holiday_spread_months: 2,
    weekend_leave_weekday: 4
  });
  
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState(null);
  const [error, setError] = useState(null);

  const fetchSettings = async () => {
    try {
      setLoading(true);
      const res = await api.get('/settings');
      setSettings(res.data);
    } catch (err) {
      setError('載入設定失敗');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSettings();
  }, []);

  const handleChange = (e) => {
    const { name, value } = e.target;
    setSettings(prev => ({
      ...prev,
      [name]: parseInt(value, 10)
    }));
  };

  const handleSave = async () => {
    try {
      setSaving(true);
      setMessage(null);
      setError(null);
      await api.put('/settings', settings);
      setMessage('設定已成功儲存！');
      setTimeout(() => setMessage(null), 3000);
    } catch (err) {
      setError('儲存設定失敗');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <p>載入中...</p>;

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1><SettingsIcon style={{ marginRight: '8px' }} /> 排班邏輯設定</h1>
        <button className="btn btn-primary" onClick={handleSave} disabled={saving}>
          <Save size={18} /> {saving ? '儲存中...' : '儲存設定'}
        </button>
      </div>
      
      {message && (
        <div className="glass-panel" style={{ marginTop: '1rem', background: 'rgba(46, 160, 67, 0.1)', borderColor: 'rgba(46, 160, 67, 0.3)' }}>
          <p style={{ color: '#3fb950', margin: 0 }}>{message}</p>
        </div>
      )}
      
      {error && (
        <div className="glass-panel" style={{ marginTop: '1rem', background: 'rgba(248, 81, 73, 0.1)', borderColor: 'rgba(248, 81, 73, 0.3)' }}>
          <p style={{ color: 'var(--danger-color)', margin: 0 }}>{error}</p>
        </div>
      )}

      <div className="glass-panel" style={{ marginTop: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.5rem', padding: '2rem' }}>
        
        <div style={{ paddingBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          <h3 style={{ margin: '0 0 1rem 0' }}>全局控管設定</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
                單日單組最大先休人數 (預設 1)
              </label>
              <input 
                type="number" 
                name="max_leave_per_group_per_day" 
                value={settings.max_leave_per_group_per_day} 
                onChange={handleChange}
                min="1"
                max="5"
                style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white' }}
              />
              <small style={{ color: 'var(--text-secondary)', display: 'block', marginTop: '4px' }}>限制 A 組與 B 組在同一天各自最多能有幾個人休假，防重疊核心機制。</small>
            </div>
            
            <div>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
                週末值班先休日 (預設 週五)
              </label>
              <select 
                name="weekend_leave_weekday" 
                value={settings.weekend_leave_weekday} 
                onChange={handleChange}
                style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white' }}
              >
                <option value="0">星期一</option>
                <option value="1">星期二</option>
                <option value="2">星期三</option>
                <option value="3">星期四</option>
                <option value="4">星期五</option>
              </select>
            </div>
          </div>
        </div>

        <div style={{ paddingBottom: '1rem', borderBottom: '1px solid rgba(255,255,255,0.1)' }}>
          <h3 style={{ margin: '0 0 1rem 0' }}>長假 (三天以上) 排班設定</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
                國定長假先休日 (預設 週四)
              </label>
              <select 
                name="long_holiday_leave_weekday" 
                value={settings.long_holiday_leave_weekday} 
                onChange={handleChange}
                style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white' }}
              >
                <option value="0">星期一</option>
                <option value="1">星期二</option>
                <option value="2">星期三</option>
                <option value="3">星期四</option>
                <option value="4">星期五</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
                發放天數分散範圍 (預設 +/- 2 月)
              </label>
              <input 
                type="number" 
                name="long_holiday_spread_months" 
                value={settings.long_holiday_spread_months} 
                onChange={handleChange}
                min="1"
                max="6"
                style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white' }}
              />
            </div>
          </div>
        </div>

        <div>
          <h3 style={{ margin: '0 0 1rem 0' }}>農曆新年 (LNY) 排班設定</h3>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '2rem' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
                每人配給天數 (預設 2)
              </label>
              <input 
                type="number" 
                name="lny_leave_days" 
                value={settings.lny_leave_days} 
                onChange={handleChange}
                min="0"
                max="10"
                style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>
                農曆新年先休日 (預設 週四)
              </label>
              <select 
                name="lny_leave_weekday" 
                value={settings.lny_leave_weekday} 
                onChange={handleChange}
                style={{ width: '100%', padding: '0.75rem', borderRadius: '8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', color: 'white' }}
              >
                <option value="0">星期一</option>
                <option value="1">星期二</option>
                <option value="2">星期三</option>
                <option value="3">星期四</option>
                <option value="4">星期五</option>
              </select>
            </div>
          </div>
        </div>

      </div>
    </div>
  );
}
