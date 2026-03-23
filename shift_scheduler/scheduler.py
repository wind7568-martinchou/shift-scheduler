import sqlite3
import datetime
import calendar
import random
from dateutil.relativedelta import relativedelta
from database import get_connection

def fetch_active_users():
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM Users WHERE is_active=1")
    users = cursor.fetchall()
    conn.close()
    
    group_a = [u['account'] for u in users if u['group_name'] == 'A']
    group_b = [u['account'] for u in users if u['group_name'] == 'B']
    return group_a, group_b

def fetch_holidays(year):
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM Holidays WHERE date LIKE ?", (f"{year}-%",))
    holidays = cursor.fetchall()
    conn.close()
    return holidays

def fetch_settings():
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    cursor = conn.cursor()
    cursor.execute("SELECT * FROM Settings")
    settings = {row['key']: row['value'] for row in cursor.fetchall()}
    conn.close()
    return {
        "max_leave_per_group_per_day": int(settings.get("max_leave_per_group_per_day", 1)),
        "lny_leave_days": int(settings.get("lny_leave_days", 2)),
        "lny_leave_weekday": int(settings.get("lny_leave_weekday", 3)),
        "long_holiday_leave_weekday": int(settings.get("long_holiday_leave_weekday", 3)),
        "long_holiday_spread_months": int(settings.get("long_holiday_spread_months", 2)),
        "weekend_leave_weekday": int(settings.get("weekend_leave_weekday", 4))
    }

def is_holiday(date_str, holidays_dict):
    return date_str in holidays_dict

def get_valid_leave_date(base_date, holidays_dict, weekend_leave_weekday):
    """
    Finds a valid leave date for normal weekend shifts (Friday of same week).
    """
    days_to_target = weekend_leave_weekday - base_date.weekday()
    target_date = base_date + datetime.timedelta(days=days_to_target)
    target_str = target_date.strftime('%Y-%m-%d')
    if target_str in holidays_dict:
        return None
    return target_str

def schedule_shifts(year):
    """Core logic to schedule shifts for the entire year based on holidays and weekends."""
    settings = fetch_settings()
    MAX_LEAVES = settings['max_leave_per_group_per_day']
    
    group_a, group_b = fetch_active_users()
    if not group_a or not group_b:
        raise ValueError("Group A or B is empty. Please add users.")
        
    random.shuffle(group_a)
    random.shuffle(group_b)
    
    holidays = fetch_holidays(year)
    holidays_dict = {h['date']: dict(h) for h in holidays}
    
    start_date = datetime.date(year, 1, 1)
    end_date = datetime.date(year, 12, 31)
    delta = datetime.timedelta(days=1)
    
    # Global Leave Capacity Tracker: max N people from A/B on any given day
    global_leave_capacity = {}
    curr = start_date
    while curr <= end_date:
        global_leave_capacity[curr.strftime('%Y-%m-%d')] = {'A': 0, 'B': 0}
        curr += delta
    
    all_shifts = []
    all_leaves = []
    # reward_shifts: shifts that earn a Thursday leave (LNY, long weekends, single-day holidays)
    reward_shifts = []  # MUST be declared BEFORE the main loop
    
    track_a_idx = 0
    track_b_idx = 0
    
    def next_user(group, idx):
        u = group[idx % len(group)]
        return u, (idx + 1) % len(group)
    
    # ==========================================================================
    # STEP 1: Collect long holiday blocks
    # ==========================================================================
    long_holiday_blocks = []
    temp_block = []
    current_date = start_date
    while current_date <= end_date:
        d_str = current_date.strftime('%Y-%m-%d')
        if d_str in holidays_dict and holidays_dict[d_str]['holiday_type'] == 'long_weekend':
            temp_block.append(current_date)
        else:
            if temp_block:
                long_holiday_blocks.append(temp_block)
                temp_block = []
        current_date += delta
    if temp_block:
        long_holiday_blocks.append(temp_block)
    
    # ==========================================================================
    # STEP 2: Identify LNY Eve and Day 1
    # ==========================================================================
    eve_date = None
    day1_date = None
    for h in holidays:
        if h['holiday_type'] == 'lunar_new_year':
            if '除夕' in (h['name'] or ''):
                eve_date = h['date']
            elif '初一' in (h['name'] or ''):
                day1_date = h['date']
    # Fallback: use first two consecutive LNY dates
    if not eve_date or not day1_date:
        lny_dates = sorted([h['date'] for h in holidays if h['holiday_type'] == 'lunar_new_year'])
        if not eve_date and len(lny_dates) > 0:
            eve_date = lny_dates[0]
        if not day1_date and len(lny_dates) > 1:
            day1_date = lny_dates[1]
    
    # ==========================================================================
    # STEP 3: LNY — all 10 work both Eve & Day 1, each earns 1 Thursday leave
    # ==========================================================================
    if eve_date and day1_date:
        for target_date, note_suffix in [(eve_date, '除夕'), (day1_date, '初一')]:
            for u in group_a + group_b:
                all_shifts.append((target_date, u, 'lunar_new_year'))
                reward_shifts.append({
                    'user': u,
                    'shift_date': target_date,
                    'shift_type': 'lunar_new_year',
                    'note': f'農曆新年 ({note_suffix})',
                    'weekday_type': 'lny'
                })
    
    # ==========================================================================
    # STEP 4: Long weekends — 1 from A and 1 from B rest the WHOLE block (no shifts, no leave).
    #         The other 8 work every day and each earn exactly 1 Thursday leave per block.
    #         The resting pair rotates each block (round-robin).
    # ==========================================================================
    track_rest_a_idx = 0
    track_rest_b_idx = 0
    rot_group_a = group_a.copy()
    rot_group_b = group_b.copy()
    random.shuffle(rot_group_a)
    random.shuffle(rot_group_b)

    for block in long_holiday_blocks:
        block_name = holidays_dict.get(block[0].strftime('%Y-%m-%d'), {}).get('name', '連假')
        
        # Pick 1 from A and 1 from B who rest this ENTIRE block
        rest_a = rot_group_a[track_rest_a_idx % len(rot_group_a)]
        rest_b = rot_group_b[track_rest_b_idx % len(rot_group_b)]
        track_rest_a_idx += 1
        track_rest_b_idx += 1
        
        workers = [u for u in group_a + group_b if u != rest_a and u != rest_b]
        
        # Add shifts for all 8 workers, every day of the block
        for d in block:
            d_str = d.strftime('%Y-%m-%d')
            for u in workers:
                all_shifts.append((d_str, u, 'long_weekend'))
        
        # Reward each of the 8 workers with exactly 1 Thursday leave for this block
        for u in workers:
            reward_shifts.append({
                'user': u,
                'shift_date': block[0].strftime('%Y-%m-%d'),
                'shift_type': 'long_weekend',
                'note': block_name,
                'weekday_type': 'long'
            })

    # ==========================================================================
    # STEP 5: Regular weekends and single-day holidays
    # ==========================================================================
    current_date = start_date
    while current_date <= end_date:
        d_str = current_date.strftime('%Y-%m-%d')
        is_weekend = current_date.weekday() >= 5
        h_info = holidays_dict.get(d_str)
        
        # Skip days handled in steps above
        if h_info and h_info['holiday_type'] in ('long_weekend', 'lunar_new_year'):
            current_date += delta
            continue
        
        if is_weekend:
            # 1 from A, 1 from B on duty; leave on the following Friday
            user_a, track_a_idx = next_user(group_a, track_a_idx)
            user_b, track_b_idx = next_user(group_b, track_b_idx)
            all_shifts.append((d_str, user_a, 'weekend'))
            all_shifts.append((d_str, user_b, 'weekend'))
            
            leave_date = get_valid_leave_date(current_date, holidays_dict, settings['weekend_leave_weekday'])
            if leave_date:
                for u, grp in [(user_a, 'A' if user_a in group_a else 'B'),
                               (user_b, 'A' if user_b in group_a else 'B')]:
                    if global_leave_capacity[leave_date][grp] < MAX_LEAVES:
                        global_leave_capacity[leave_date][grp] += 1
                        all_leaves.append((u, d_str, leave_date, 'Shift_leave', '週末'))
                        
        elif h_info and h_info['holiday_type'] == 'single_day':
            # Single-day national holiday → earns a Thursday leave
            user_a, track_a_idx = next_user(group_a, track_a_idx)
            user_b, track_b_idx = next_user(group_b, track_b_idx)
            all_shifts.append((d_str, user_a, 'single_day'))
            all_shifts.append((d_str, user_b, 'single_day'))
            note = h_info.get('name') or '國定假日'
            for u in [user_a, user_b]:
                reward_shifts.append({
                    'user': u,
                    'shift_date': d_str,
                    'shift_type': 'single_day',
                    'note': note,
                    'weekday_type': 'long'  # uses long_holiday_leave_weekday (Thursday)
                })
        
        current_date += delta

    # ==========================================================================
    # STEP 6: Assign Thursday leaves to all reward_shifts chronologically
    # ==========================================================================
    reward_shifts.sort(key=lambda x: x['shift_date'])

    for rs in reward_shifts:
        u = rs['user']
        group_id = 'A' if u in group_a else 'B'
        shift_date_obj = datetime.datetime.strptime(rs['shift_date'], '%Y-%m-%d').date()
        target_weekday = settings['lny_leave_weekday'] if rs['weekday_type'] == 'lny' else settings['long_holiday_leave_weekday']
        spread = settings['long_holiday_spread_months']
        
        search_start = shift_date_obj - relativedelta(months=spread)
        if search_start < start_date:
            search_start = start_date
        
        assigned_dt = None
        curr_chk = search_start
        while curr_chk <= end_date:
            chk_str = curr_chk.strftime('%Y-%m-%d')
            if curr_chk.weekday() == target_weekday and chk_str not in holidays_dict:
                if global_leave_capacity.get(chk_str, {}).get(group_id, MAX_LEAVES) < MAX_LEAVES:
                    global_leave_capacity[chk_str][group_id] += 1
                    assigned_dt = chk_str
                    break
            curr_chk += delta
        
        if assigned_dt:
            all_leaves.append((u, rs['shift_date'], assigned_dt, 'Shift_leave', rs['note']))

    # ==========================================================================
    # STEP 7: Save to DB
    # ==========================================================================
    conn = get_connection()
    c = conn.cursor()
    c.execute("DELETE FROM Shifts WHERE date LIKE ?", (f"{year}-%",))
    c.execute("DELETE FROM Leaves WHERE shift_date LIKE ? OR shift_date LIKE ?", (f"{year}-%", f"{year}-LNY-%"))
    
    for shift in all_shifts:
        c.execute("INSERT OR REPLACE INTO Shifts (date, account, shift_type) VALUES (?, ?, ?)", shift)
        
    for leave in all_leaves:
        c.execute('''
            INSERT OR REPLACE INTO Leaves (account, shift_date, leave_date, type, note) 
            VALUES (?, ?, ?, ?, ?)
        ''', (leave[0], leave[1], leave[2], leave[3], leave[4]))
        
    conn.commit()
    conn.close()
    
    return True
