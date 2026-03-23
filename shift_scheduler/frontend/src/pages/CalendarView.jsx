import { useState, useEffect } from 'react';
import { Calendar, momentLocalizer } from 'react-big-calendar';
import { Download } from 'lucide-react';
import moment from 'moment';
import 'react-big-calendar/lib/css/react-big-calendar.css';
import api from '../api';

const localizer = momentLocalizer(moment);

export default function CalendarView() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [schedule, setSchedule] = useState([]);
  const [users, setUsers] = useState([]);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(false);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [editing, setEditing] = useState(false);
  const [addingEvent, setAddingEvent] = useState(false);
  const [newEvent, setNewEvent] = useState({ account: '', shift_date: '', leave_date: '', shift_type: 'weekend/single_day' });
  const [newAccount, setNewAccount] = useState('');
  const [error, setError] = useState(null);

  const fetchScheduleAndUsers = async () => {
    try {
      setLoading(true);
      const [schedRes, userRes] = await Promise.all([
        api.get(`/schedule?year=${year}`),
        api.get('/users')
      ]);
      setSchedule(schedRes.data);
      setUsers(userRes.data);
      
      // Transform schedule to Calendar Events
      // NOW: Display ALL events on the leave date (Date), because we care about when people are resting.
      const calEvents = schedRes.data
        .filter(row => row.Date) // ONLY SHOW LEAVE DAYS
        .map((row, idx) => {
        // Find valid date to position the event
        const eventDate = new Date(row.Date);
        
        let displayTitle = '';
        const note = row.Note || '';
        
        if (note) {
            // Remove 'Shift' and other suffixes we might have added, then trim
            let cleanNote = note.replace(' Shift', '').replace('Shift', '').replace('Leave', '').trim();
            
            // Map common types if they are still English in DB (for backward compatibility)
            if (cleanNote === 'Weekend' || cleanNote === 'Weekend Shift') cleanNote = '週末';
            if (cleanNote === 'LNY' || cleanNote === 'LNY Leave') cleanNote = '農曆新年';
            if (cleanNote === 'Single Day Holiday') cleanNote = '國定假日';
            
            displayTitle = `${cleanNote}先休: ${row.Account}`;
        } else {
            displayTitle = `先休: ${row.Account}`;
        }
        
        return {
          id: idx,
          title: displayTitle,
          start: eventDate,
          end: eventDate,
          allDay: true,
          resource: row,
          type: 'leave' // now everything represents a leave on the calendar visually
        };
      }).filter(e => e.start.toString() !== 'Invalid Date');
      
      setEvents(calEvents);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchScheduleAndUsers();
  }, [year]);

  const handleSelectEvent = (event) => {
    setSelectedEvent(event);
    setNewAccount(event.resource.Account);
    setEditing(false);
    setError(null);
  };

  const handleSaveShift = async () => {
    if (!selectedEvent) return;
    try {
      setError(null);
      await api.put('/schedule/shift', {
        account: selectedEvent.resource.Account,
        shift_date: selectedEvent.resource.Shift_work_date,
        new_account: newAccount,
        shift_type: selectedEvent.resource.shift_type
      });
      setSelectedEvent(null);
      fetchScheduleAndUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Failed to update shift');
    }
  };

  const handleDeleteEvent = async () => {
    if (!selectedEvent) return;
    if (!confirm('確定要刪除這筆排班與先休紀錄嗎？')) return;
    try {
        setError(null);
        await api.delete('/schedule/event', {
            data: { account: selectedEvent.resource.Account, shift_date: selectedEvent.resource.Shift_work_date }
        });
        setSelectedEvent(null);
        fetchScheduleAndUsers();
    } catch (err) {
        setError(err.response?.data?.detail || 'Failed to delete event');
    }
  };
  
  const handleSubmitForm = async () => {
    if (!selectedEvent) return;
    try {
        setError(null);
        await api.put('/schedule/submit_form', {
             account: selectedEvent.resource.Account,
             shift_date: selectedEvent.resource.Shift_work_date
        });
        // Open the external form URL in a new tab
        window.open('https://synois.synology.com/api/questionnaire.php?id=59', '_blank');
        fetchScheduleAndUsers();
        // Update local state to reflect UI change immediately
        const updatedEvent = {...selectedEvent};
        updatedEvent.resource.Form_submitted = true;
        setSelectedEvent(updatedEvent);
    } catch (err) {
        setError(err.response?.data?.detail || 'Failed to update form status');
    }
  };
  
  const handleCreateEvent = async (e) => {
      e.preventDefault();
      try {
          setError(null);
          await api.post('/schedule/event', newEvent);
          setAddingEvent(false);
          setNewEvent({ account: '', shift_date: '', leave_date: '', shift_type: 'weekend/single_day' });
          fetchScheduleAndUsers();
      } catch (err) {
          setError(err.response?.data?.detail || 'Failed to create event');
      }
  };

  const handleExportCSV = () => {
    if (!schedule.length) return;
    const rows = schedule.filter(row => row.Date);
    const header = ['備註 (Note)', '先休日期 (Leave Date)', '帳號 (Account)', '假別 (Type)', '實際值班日 (Work Date)'];
    const lines = rows.map(row => [
      `"${(row.Note || '').replace(/"/g, '""')}"`,
      `"${row.Date || ''}"`,
      `"${row.Account || ''}"`,
      `"${row.Type || 'Shift_leave'}"`,
      `"${row.Shift_work_date || ''}"`
    ].join(','));
    const csvContent = [header.join(','), ...lines].join('\n');
    const blob = new Blob(['\uFEFF' + csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `calendar_leave_${year}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const eventStyleGetter = (event) => {
    // Determine color based on the type of leave / holiday name
    let backgroundColor = 'rgba(255, 123, 114, 0.15)'; // Default soft red
    let borderLeftColor = 'var(--danger-color)';
    let textColor = 'var(--text-primary)';
    
    if (event.resource.Form_submitted) {
        backgroundColor = 'rgba(46, 160, 67, 0.15)'; // Green if submitted
        borderLeftColor = 'var(--success-color)';
    } else {
        // Color code based on holiday names
        const note = event.resource.Note || '';
        if (note.includes('端午')) {
            backgroundColor = 'rgba(210, 168, 255, 0.2)'; // Purple
            borderLeftColor = '#d2a8ff';
        } else if (note.includes('中秋')) {
            backgroundColor = 'rgba(242, 204, 96, 0.2)'; // Yellow
            borderLeftColor = '#f2cc60';
        } else if (note.includes('清明') || note.includes('掃墓') || note.includes('兒童')) {
            backgroundColor = 'rgba(121, 192, 255, 0.2)'; // Blue
            borderLeftColor = '#79c0ff';
        } else if (note.includes('國慶') || note.includes('雙十')) {
            backgroundColor = 'rgba(255, 123, 114, 0.3)'; // Stronger red
            borderLeftColor = '#ff7b72';
        } else if (event.resource.shift_type === 'lunar_new_year' || note.includes('春節')) {
            backgroundColor = 'rgba(255, 166, 87, 0.2)'; // Orange
            borderLeftColor = '#ffa657';
        }
    }

    return {
      style: {
        backgroundColor,
        borderLeft: `3px solid ${borderLeftColor}`,
        borderRadius: '4px',
        opacity: 0.9,
        color: textColor,
        border: 'none',
        borderLeftStyle: 'solid',
        display: 'block',
        marginBottom: '2px', // Space between events
        fontSize: '0.85rem'
      }
    };
  };

  return (
    <div>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <h1>📅 行事曆檢視 (先休查詢)</h1>
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          <button className="btn btn-primary" onClick={() => setAddingEvent(true)}>+ 新增手動排班</button>
          <button
            className="btn"
            onClick={handleExportCSV}
            style={{ border: '1px solid var(--panel-border)', color: 'var(--text-primary)', background: 'rgba(255,255,255,0.05)', display: 'flex', alignItems: 'center', gap: '0.4rem' }}
          >
            <Download size={16} /> 匯出 CSV
          </button>
          <label style={{ color: 'var(--text-secondary)', marginLeft: '0.5rem' }}>選擇年份:</label>
          <select value={year} onChange={e => setYear(Number(e.target.value))} style={{ width: '120px' }}>
            {[2026, 2027, 2028].map(y => <option key={y} value={y}>{y} 年</option>)}
          </select>
        </div>
      </div>
      
      <div className="glass-panel" style={{ marginTop: '1.5rem', height: '600px', backgroundColor: 'rgba(13, 17, 23, 0.8)' }}>
        {loading ? <p>載入中...</p> : (
          <Calendar
            localizer={localizer}
            events={events}
            startAccessor="start"
            endAccessor="end"
            views={['month', 'week']}
            defaultDate={new Date()} // Now automatically stays on today
            eventPropGetter={eventStyleGetter}
            onSelectEvent={handleSelectEvent}
            popup={false} // Disable +X more popup to show all events inline
            style={{ 
               height: 1200, // Make calendar much taller to fit all events
               color: 'var(--text-primary)',
            }}
          />
        )}
      </div>

      {/* Modern Modal for Editing */}
      {selectedEvent && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000
        }}>
          <div className="glass-panel" style={{ width: '400px', border: '1px solid var(--accent-color)' }}>
            <h2 style={{ marginTop: 0 }}>調片/換班管理</h2>
            <div style={{ marginBottom: '1rem' }}>
              <p><strong>值班日:</strong> {selectedEvent.resource.Shift_work_date}</p>
              <p><strong>先休日:</strong> {selectedEvent.resource.Date}</p>
              <p><strong>類型:</strong> {selectedEvent.resource.shift_type === 'lunar_new_year' ? '農曆新年特休' : '一般週末/假日先休'}</p>
              <p><strong>人員:</strong> {selectedEvent.resource.Account}</p>
              <p>
                <strong>移調單狀態:</strong> 
                <span className="badge" style={{ marginLeft: '10px', backgroundColor: selectedEvent.resource.Form_submitted ? 'var(--success-color)' : 'var(--danger-color)', color: '#0d1117' }}>
                    {selectedEvent.resource.Form_submitted ? '已送移調單' : '未送移調單'}
                </span>
              </p>
            </div>
            
            <hr style={{ border: 'none', borderTop: '1px solid var(--panel-border)', margin: '1rem 0' }} />
            
            <div style={{ marginBottom: '1.5rem' }}>
              <label style={{ display: 'block', marginBottom: '0.5rem', color: 'var(--text-secondary)' }}>更換人員為:</label>
              <select value={newAccount} onChange={e => setNewAccount(e.target.value)}>
                {users.map(u => (
                  <option key={u.id} value={u.account}>{u.account} ({u.group_name}組)</option>
                ))}
              </select>
              <button className="btn btn-primary" style={{ marginTop: '0.5rem', width: '100%' }} onClick={handleSaveShift}>儲存變更人員</button>
            </div>
            
            {error && <p style={{ color: 'var(--danger-color)' }}>{error}</p>}
            
            <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'space-between', marginTop: '1.5rem' }}>
              <button className="btn btn-danger" onClick={handleDeleteEvent}>刪除此班別</button>
              
              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button className="btn" style={{ background: 'transparent', color: 'var(--text-secondary)' }} onClick={() => setSelectedEvent(null)}>取消</button>
                <button 
                  className="btn" 
                  style={{ backgroundColor: selectedEvent.resource.Form_submitted ? 'var(--panel-border)' : 'var(--accent-color)', color: selectedEvent.resource.Form_submitted ? 'var(--text-secondary)' : '#0d1117' }} 
                  onClick={handleSubmitForm}
                  disabled={selectedEvent.resource.Form_submitted}
                >
                    送移調單
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      
      {/* Create Event Modal */}
      {addingEvent && (
        <div style={{
          position: 'fixed', top: 0, left: 0, right: 0, bottom: 0,
          background: 'rgba(0,0,0,0.6)', backdropFilter: 'blur(4px)',
          display: 'flex', alignItems: 'center', justifyContent: 'center',
          zIndex: 1000
        }}>
          <div className="glass-panel" style={{ width: '400px', border: '1px solid var(--success-color)' }}>
            <h2 style={{ marginTop: 0 }}>手動新增排班與先休</h2>
            <form onSubmit={handleCreateEvent} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.3rem' }}>人員</label>
                  <select required value={newEvent.account} onChange={e => setNewEvent({...newEvent, account: e.target.value})}>
                    <option value="">選擇人員</option>
                    {users.map(u => <option key={u.id} value={u.account}>{u.account} ({u.group_name}組)</option>)}
                  </select>
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.3rem' }}>值班日 (Work Date)</label>
                  <input type="date" required value={newEvent.shift_date} onChange={e => setNewEvent({...newEvent, shift_date: e.target.value})} />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.3rem' }}>先先日 (Leave Date)</label>
                  <input type="date" required value={newEvent.leave_date} onChange={e => setNewEvent({...newEvent, leave_date: e.target.value})} />
                </div>
                <div>
                  <label style={{ display: 'block', marginBottom: '0.3rem' }}>排班屬性 (Shift Type)</label>
                  <select required value={newEvent.shift_type} onChange={e => setNewEvent({...newEvent, shift_type: e.target.value})}>
                     <option value="weekend/single_day">一般週末/國定假日</option>
                     <option value="long_weekend">三天以上連假</option>
                     <option value="lunar_new_year">農曆新年</option>
                  </select>
                </div>
                {error && <p style={{ color: 'var(--danger-color)' }}>{error}</p>}
                <div style={{ display: 'flex', gap: '0.5rem', justifyContent: 'flex-end', marginTop: '1rem' }}>
                  <button type="button" className="btn" style={{ background: 'transparent', color: 'var(--text-secondary)' }} onClick={() => setAddingEvent(false)}>取消</button>
                  <button type="submit" className="btn btn-primary">新增</button>
                </div>
            </form>
          </div>
        </div>
      )}
      
      {/* Dynamic override for react-big-calendar styles to fit dark mode */}
      <style dangerouslySetInnerHTML={{__html: `
        .rbc-month-view, .rbc-time-view, .rbc-header {
          border-color: var(--panel-border) !important;
        }
        .rbc-day-bg, .rbc-timeslot-group {
          border-color: var(--panel-border) !important;
        }
        .rbc-off-range-bg {
          background: rgba(0,0,0,0.2) !important;
        }
        .rbc-today {
          background: rgba(88, 166, 255, 0.05) !important;
        }
        .rbc-btn-group button {
          color: var(--text-primary);
          border-color: var(--panel-border);
        }
        .rbc-btn-group button.rbc-active, .rbc-btn-group button:hover {
          background: var(--panel-bg);
          color: var(--accent-color);
        }
        .rbc-month-row {
          overflow: visible !important; /* Allow rows to expand */
          min-height: 180px; /* Give enough default height */
        }
        .rbc-row-content {
          z-index: 1;
        }
        .rbc-event {
          padding: 2px 5px !important;
        }
        .rbc-event-content {
           white-space: normal !important; /* Allow text to wrap if needed */
        }
      `}} />
    </div>
  );
}
