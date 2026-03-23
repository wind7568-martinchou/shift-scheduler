import sqlite3
import os

_data_dir = os.environ.get('DATA_DIR', os.path.dirname(os.path.abspath(__file__)))
DB_PATH = os.path.join(_data_dir, 'shift_scheduler.db')


def get_connection():
    return sqlite3.connect(DB_PATH)

def init_db():
    conn = get_connection()
    cursor = conn.cursor()
    
    # Users table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS Users (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            account TEXT UNIQUE NOT NULL,
            group_name TEXT NOT NULL,
            is_active BOOLEAN NOT NULL DEFAULT 1
        )
    ''')
    
    # Holidays table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS Holidays (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date DATE UNIQUE NOT NULL,
            holiday_type TEXT NOT NULL, -- 'weekend', 'long_weekend', 'lunar_new_year', 'single_day'
            name TEXT
        )
    ''')
    
    # Shifts table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS Shifts (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date DATE NOT NULL,
            account TEXT NOT NULL,
            shift_type TEXT NOT NULL,
            UNIQUE(date, account),
            FOREIGN KEY (account) REFERENCES Users (account)
        )
    ''')
    
    # Leaves table (Shift_leave)
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS Leaves (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            account TEXT NOT NULL,
            shift_date DATE NOT NULL,
            leave_date DATE NOT NULL,
            note TEXT,
            type TEXT DEFAULT 'Shift_leave',
            misc_leave_hours REAL,
            form_submitted BOOLEAN DEFAULT 0,
            UNIQUE(account, shift_date),
            FOREIGN KEY (account) REFERENCES Users (account)
        )
    ''')
    
    # Settings table
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS Settings (
            key TEXT PRIMARY KEY,
            value TEXT NOT NULL
        )
    ''')
    
    # Check if form_submitted exists, if not, add it (Backward compatibility)
    cursor.execute("PRAGMA table_info(Leaves)")
    columns = [col[1] for col in cursor.fetchall()]
    if 'form_submitted' not in columns:
        cursor.execute("ALTER TABLE Leaves ADD COLUMN form_submitted BOOLEAN DEFAULT 0")
    
    # Pre-populate default users
    default_users = [
        ('jimcheng', 'A'), ('lingwu', 'A'), ('yuchenglin', 'A'), ('haileyshih', 'A'), ('kazewu', 'A'),
        ('cheryltsai', 'B'), ('pennywu', 'B'), ('arthurlin', 'B'), ('dinohsu', 'B'), ('wendypeng', 'B')
    ]
    
    cursor.execute('SELECT COUNT(*) FROM Users')
    if cursor.fetchone()[0] == 0:
        cursor.executemany('''
            INSERT INTO Users (account, group_name) VALUES (?, ?)
        ''', default_users)
        
    default_settings = [
        ('max_leave_per_group_per_day', '1'),
        ('lny_leave_days', '2'),
        ('lny_leave_weekday', '3'),
        ('long_holiday_leave_weekday', '3'),
        ('long_holiday_spread_months', '2'),
        ('weekend_leave_weekday', '4')
    ]
    cursor.executemany('''
        INSERT OR IGNORE INTO Settings (key, value) VALUES (?, ?)
    ''', default_settings)
        
    conn.commit()
    conn.close()

if __name__ == '__main__':
    init_db()
    print("Database initialized successfully.")
