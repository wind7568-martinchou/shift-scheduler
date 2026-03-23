import { useState, useEffect } from 'react';
import { Calendar, Download, Play, Trash2 } from 'lucide-react';
import api from '../api';

export default function Dashboard() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [month, setMonth] = useState('ALL');
  const [schedule, setSchedule] = useState([]);
  const [loading, setLoading] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [clearing, setClearing] = useState(false);
  const [error, setError] = useState(null);
  
  const fetchSchedule = async () => {
    try {
      setLoading(true);
      setError(null);
      const url = month === 'ALL' ? `/schedule?year=${year}` : `/schedule?year=${year}&month=${month}`;
      const response = await api.get(url);
      setSchedule(response.data.filter(row => row.Date));
    } catch (err) {
      setError('載入排班表失敗。可能是資料庫未就緒。');
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchSchedule();
  }, [year, month]);

  const handleGenerate = async () => {
    try {
      setGenerating(true);
      setError(null);
      await api.post('/schedule/generate', { year });
      await fetchSchedule();
    } catch (err) {
      setError('產出排班表失敗：' + (err.response?.data?.detail || err.message));
    } finally {
      setGenerating(false);
    }
  };

  const handleClear = async () => {
    if (!window.confirm(`確定要清空 ${year} 年的所有排班與休假紀錄嗎？此動作無法復原。`)) return;
    try {
      setClearing(true);
      setError(null);
      await api.delete(`/schedule/clear?year=${year}`);
      await fetchSchedule();
    } catch (err) {
      setError('清空排班失敗：' + (err.response?.data?.detail || err.message));
    } finally {
      setClearing(false);
    }
  };

  const handleExport = () => {
    window.open(`http://localhost:8000/api/schedule/export?year=${year}`, '_blank');
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>🗂️ 排班總覽 ({year})</h1>
        <div style={{ display: 'flex', gap: '1rem' }}>
          <button className="btn btn-primary" onClick={handleGenerate} disabled={generating || clearing}>
            <Play size={18} /> {generating ? '運算中...' : '產生排班表'}
          </button>
          <button className="btn btn-danger" onClick={handleClear} disabled={generating || clearing}>
            <Trash2 size={18} /> {clearing ? '清空中...' : '清空排班'}
          </button>
          <button className="btn" onClick={handleExport} style={{ border: '1px solid var(--panel-border)', color: 'var(--text-primary)', background: 'rgba(255,255,255,0.05)' }}>
            <Download size={18} /> 下載 CSV
          </button>
        </div>
      </div>

      <div className="glass-panel" style={{ marginTop: '1.5rem', display: 'flex', gap: '1rem', padding: '1rem' }}>
        <div style={{ flex: 1 }}>
          <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>年份</label>
          <select value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[2026, 2027, 2028].map(y => <option key={y} value={y}>{y} 年</option>)}
          </select>
        </div>
        <div style={{ flex: 1 }}>
          <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>月份</label>
          <select value={month} onChange={(e) => setMonth(e.target.value)}>
            <option value="ALL">全年</option>
            {Array.from({length: 12}, (_, i) => i + 1).map(m => (
              <option key={m} value={m}>{m} 月</option>
            ))}
          </select>
        </div>
      </div>

      {error && (
        <div className="glass-panel" style={{ marginTop: '1.5rem', background: 'rgba(248, 81, 73, 0.1)', borderColor: 'rgba(248, 81, 73, 0.3)' }}>
          <p style={{ color: 'var(--danger-color)', margin: 0 }}>{error}</p>
        </div>
      )}

      <div className="glass-panel" style={{ marginTop: '1.5rem' }}>
        {loading ? (
          <p>載入中...</p>
        ) : schedule.length === 0 ? (
          <div style={{ textAlign: 'center', padding: '3rem' }}>
            <Calendar size={48} style={{ color: 'var(--text-secondary)', marginBottom: '1rem' }} opacity={0.5} />
            <p>目前尚無排班資料。請點擊右上角「產生排班表」。</p>
          </div>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>📝 備註 (Note)</th>
                  <th>📅 先休日期 (Date)</th>
                  <th>👤 帳號 (Account)</th>
                  <th>📌 值班類型 (Shift)</th>
                  <th>⏱️ 衍生時數 (Misc Hours)</th>
                  <th>🏢 實際值班日 (Work Date)</th>
                </tr>
              </thead>
              <tbody>
                {schedule.map((row, idx) => (
                  <tr key={idx}>
                    <td>{row.Note}</td>
                    <td style={{ fontWeight: row.shift_type === 'lunar_new_year' ? 'bold' : 'normal', color: row.shift_type === 'lunar_new_year' ? 'var(--danger-color)' : 'inherit' }}>
                      {row.Date}
                    </td>
                    <td>
                      <span className={`badge badge-${row.Account.endsWith('wu') || row.Account === 'jimcheng' || row.Account === 'yuchenglin' || row.Account === 'haileyshih' || row.Account === 'kazewu' ? 'A' : 'B'}`}>
                        {row.Account}
                      </span>
                    </td>
                    <td><span style={{opacity: 0.7}}>{row.Type} ({row.shift_type})</span></td>
                    <td>{row.Misc_leave_hours || '-'}</td>
                    <td>{row.Shift_work_date}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
