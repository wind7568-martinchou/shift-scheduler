import { useState, useEffect } from 'react';
import { Trash2, UserPlus } from 'lucide-react';
import api from '../api';

export default function Users() {
  const [users, setUsers] = useState([]);
  const [account, setAccount] = useState('');
  const [group, setGroup] = useState('A');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  const fetchUsers = async () => {
    try {
      setLoading(true);
      const res = await api.get('/users');
      setUsers(res.data);
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchUsers();
  }, []);

  const handleAdd = async (e) => {
    e.preventDefault();
    if (!account) return;
    try {
      setError(null);
      await api.post('/users', { account, group_name: group });
      setAccount('');
      fetchUsers();
    } catch (err) {
      setError(err.response?.data?.detail || 'Add failed');
    }
  };

  const handleDelete = async (userAccount) => {
    if (!confirm(`確定要刪除 ${userAccount} 嗎？`)) return;
    try {
      await api.delete(`/users/${userAccount}`);
      fetchUsers();
    } catch (err) {
      console.error(err);
    }
  };

  return (
    <div>
      <h1>👥 人員與群組管理</h1>
      
      <div className="grid-cols-2">
        <div className="glass-panel">
          <h2>新增人員</h2>
          {error && <p style={{ color: 'var(--danger-color)' }}>{error}</p>}
          <form onSubmit={handleAdd} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '0.3rem' }}>帳號 (Account)</label>
              <input value={account} onChange={e => setAccount(e.target.value)} placeholder="例如: john.doe" />
            </div>
            <div>
              <label style={{ display: 'block', marginBottom: '0.3rem' }}>群組 (Group)</label>
              <select value={group} onChange={e => setGroup(e.target.value)}>
                <option value="A">組別 A</option>
                <option value="B">組別 B</option>
              </select>
            </div>
            <button type="submit" className="btn btn-primary" style={{ marginTop: '0.5rem' }}>
              <UserPlus size={18} /> 新增
            </button>
          </form>
        </div>
        
        <div className="glass-panel">
          <h2>人員名單 ({users.length} 人)</h2>
          {loading ? <p>載入中...</p> : (
            <div style={{ maxHeight: '400px', overflowY: 'auto' }}>
              <table style={{ marginTop: 0 }}>
                <thead>
                  <tr>
                    <th>帳號</th>
                    <th>群組</th>
                    <th style={{ width: '60px' }}>操作</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map(u => (
                    <tr key={u.id}>
                      <td style={{ fontWeight: '500' }}>{u.account}</td>
                      <td><span className={`badge badge-${u.group_name}`}>{u.group_name} 組</span></td>
                      <td>
                        <button onClick={() => handleDelete(u.account)} style={{ background: 'transparent', border: 'none', color: 'var(--danger-color)', cursor: 'pointer', padding: '4px' }}>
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
