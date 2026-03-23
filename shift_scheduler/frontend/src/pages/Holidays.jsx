import { useState, useEffect } from 'react';
import { Trash2, CalendarPlus, DownloadCloud } from 'lucide-react';
import api from '../api';

export default function Holidays() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [holidays, setHolidays] = useState([]);
  const [date, setDate] = useState('');
  const [type, setType] = useState('weekend');
  const [name, setName] = useState('');
  const [loading, setLoading] = useState(false);
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState(null);

  const fetchHolidays = async () => {
    try {
      setLoading(true);
      const res = await api.get(`/holidays?year=${year}`);
      setHolidays(res.data);
      
      // Auto-trigger import if no holidays found
      if (res.data.length === 0 && year >= 2023) {
          try {
             setImporting(true);
             await api.post('/holidays/import', { year });
             const newRes = await api.get(`/holidays?year=${year}`);
             setHolidays(newRes.data);
          } catch(importErr) {
             console.error("Auto import failed on load", importErr);
          } finally {
             setImporting(false);
          }
      }
      
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchHolidays();
  }, [year]);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!date) return;
    try {
      setError(null);
      await api.post('/holidays', { date, holiday_type: type, name });
      setDate('');
      setName('');
      fetchHolidays();
    } catch (err) {
      setError(err.response?.data?.detail || 'Add failed');
    }
  };

  const handleDelete = async (id) => {
    if (!confirm('確定要刪除此假日嗎？')) return;
    try {
      await api.delete(`/holidays/${id}`);
      fetchHolidays();
    } catch (err) {
      console.error(err);
    }
  };

  const getTypeLabel = (t) => {
    const map = {
      'weekend': '一般週末',
      'long_weekend': '三天以上連假',
      'lunar_new_year': '農曆新年',
      'single_day': '單日國定假日'
    };
    return map[t] || t;
  };

  const handleImport = async () => {
    try {
      setImporting(true);
      setError(null);
      const res = await api.post('/holidays/import', { year });
      alert(res.data.message);
      fetchHolidays();
    } catch (err) {
      setError(err.response?.data?.detail || 'Import failed');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>🏖️ 行事曆與假日設定</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button 
             className="btn" 
             style={{ background: 'white', color: '#0d1117', marginRight: '1rem' }}
             onClick={handleImport}
             disabled={importing}
          >
            <DownloadCloud size={18} /> {importing ? '匯入中...' : `自動匯入 ${year} 國定假日`}
          </button>
          <label style={{ color: 'var(--text-secondary)' }}>設定年份:</label>
          <select value={year} onChange={e => setYear(Number(e.target.value))} style={{ width: '120px' }}>
            {[2026, 2027, 2028].map(y => <option key={y} value={y}>{y} 年</option>)}
          </select>
        </div>
      </div>
      
      <div className="grid-cols-2" style={{ marginTop: '1.5rem' }}>
        <div className="glass-panel">
          <h2>新增假日</h2>
          {error && <p style={{ color: 'var(--danger-color)' }}>{error}</p>}
          <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '0.3rem' }}>日期 (Date)</label>
              <input type="date" value={date} onChange={e => setDate(e.target.value)} />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: '0.3rem' }}>屬性 (Type)</label>
              <select value={type} onChange={e => setType(e.target.value)}>
                <option value="weekend">一般週末 (Weekend)</option>
                <option value="long_weekend">三天以上連假 (Long Weekend)</option>
                <option value="lunar_new_year">農曆新年 (Lunar New Year)</option>
                <option value="single_day">單日國定假日 (Single Day)</option>
              </select>
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: '0.3rem' }}>名稱 (Name - 選填)</label>
              <input value={name} onChange={e => setName(e.target.value)} placeholder="例如: 中秋節" />
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
              <CalendarPlus size={18} /> 新增
            </button>
          </form>
        </div>
        
        <div className="glass-panel">
          <h2>假日清單 ({holidays.length} 天)</h2>
          {loading ? <p>載入中...</p> : (
            <div style={{ maxHeight: '420px', overflowY: 'auto' }}>
              <table style={{ marginTop: 0 }}>
                <thead>
                  <tr>
                    <th>日期</th>
                    <th>名稱</th>
                    <th>屬性</th>
                    <th style={{ width: '60px' }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {holidays.map(h => (
                    <tr key={h.id}>
                      <td style={{ fontWeight: '500', color: h.holiday_type === 'lunar_new_year' ? 'var(--danger-color)' : 'var(--text-primary)' }}>{h.date}</td>
                      <td>{h.name || '-'}</td>
                      <td><span className="badge" style={{ background: 'rgba(255,255,255,0.1)' }}>{getTypeLabel(h.holiday_type)}</span></td>
                      <td>
                        <button onClick={() => handleDelete(h.id)} style={{ background: 'transparent', border: 'none', color: 'var(--danger-color)', cursor: 'pointer', padding: '4px' }}>
                          <Trash2 size={16} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
