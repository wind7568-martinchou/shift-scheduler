import requests
import datetime
from collections import defaultdict

# 台灣政府開放資料：中華民國政府行政機關辦公日曆表
# JSON URL (這是一份涵蓋歷年的開放資料，但有時格式會變，這裡我們抓取最新的通用格式)
GOV_CALENDAR_URL = "https://cdn.jsdelivr.net/gh/ruyut/TaiwanCalendar/data/{year}.json"

def fetch_taiwan_holidays(year):
    """
    獲取指定年度的台灣國定假日與週末並分類。
    """
    try:
        url = GOV_CALENDAR_URL.format(year=year)
        response = requests.get(url, timeout=10)
        
        if response.status_code != 200:
            raise Exception(f"Failed to fetch calendar data for {year}. Status code: {response.status_code}")
            
        data = response.json()
    except Exception as e:
        print(f"Error fetching data: {e}")
        return []

    # Format the data into a dictionary by date for easier consecutive processing
    off_days_dict = {}
    for item in data:
        if item.get('isHoliday'):
            d_str = item.get('date') # YYYYMMDD
            d_formatted = f"{d_str[:4]}-{d_str[4:6]}-{d_str[6:]}"
            off_days_dict[d_formatted] = item.get('description', '')
            
    sorted_dates = sorted(list(off_days_dict.keys()))
    
    # Analyze and group consecutive holidays
    blocks = []
    current_block = []
    
    for d_str in sorted_dates:
        if not current_block:
            current_block.append(d_str)
        else:
            prev_date = datetime.datetime.strptime(current_block[-1], "%Y-%m-%d").date()
            curr_date = datetime.datetime.strptime(d_str, "%Y-%m-%d").date()
            if (curr_date - prev_date).days == 1:
                current_block.append(d_str)
            else:
                blocks.append(current_block)
                current_block = [d_str]
                
    if current_block:
        blocks.append(current_block)

    holidays = []
    
    # Process each block
    for block in blocks:
        block_length = len(block)
        
        # Check if the block contains lunar new year keywords
        has_lunar = any(keyword in off_days_dict[d] for d in block for keyword in ['農曆', '除夕', '春節', '初一', '初二', '初三', '初四', '初五'])
        
        # Determine a consolidated name for the block if it's a long weekend
        block_name = None
        if has_lunar:
            block_name = "農曆新年"
        elif block_length >= 3:
            # Find a descriptive name in the block (avoiding '星期X' and generic '補假' if possible)
            # Priority keywords
            priority_keywords = ['中秋', '端午', '國慶', '元旦', '228', '兒童', '清明', '開國']
            
            # 1. Filter out generic "星期" and common noise
            descriptive_names = [off_days_dict[d] for d in block if off_days_dict[d] and '星期' not in off_days_dict[d]]
            
            # 2. Try to find priority keywords first
            priority_names = []
            for kw in priority_keywords:
                for name in descriptive_names:
                    if kw in name:
                        priority_names.append(name)
                        break # found one for this keyword
            
            # 3. Clean up the names (remove '中華民國', '日' etc)
            def clean_h_name(n):
                return n.replace('中華民國', '').replace('國慶日', '國慶').replace('開國紀念日', '元旦').replace('和平紀念日', '228').replace('紀念日', '')

            # 4. Final selection logic
            if any('兒童節' in n for n in descriptive_names) and any('民族掃墓節' in n for n in descriptive_names or '清明' in n for n in descriptive_names):
                block_name = "清明連假"
            elif priority_names:
                block_name = f"{clean_h_name(priority_names[0])}連假"
            else:
                # Fallback to the first descriptive name that isn't just "補假"
                filtered_names = [n for n in descriptive_names if '補假' not in n]
                if filtered_names:
                    block_name = f"{clean_h_name(filtered_names[0])}連假"
                elif descriptive_names:
                    block_name = f"{clean_h_name(descriptive_names[0])}連假"
                else:
                    block_name = "連假"
        
        for date_val in block:
            desc = off_days_dict[date_val]
            
            if has_lunar:
                h_type = 'lunar_new_year'
            elif block_length >= 3:
                h_type = 'long_weekend'
            else:
                dt = datetime.datetime.strptime(date_val, "%Y-%m-%d")
                if dt.weekday() >= 5: # Saturday or Sunday
                    h_type = 'weekend'
                else:
                    h_type = 'single_day'
            
            # Use block_name if available (for consolidation), else use cleaned desc
            name = block_name
            if has_lunar:
                # Special detail for LNY Eve and Day 1 if they exist in the description
                if '除夕' in desc:
                    name = "農曆新年 (除夕)"
                elif '春節' in desc or '初一' in desc:
                    name = "農曆新年 (初一)"
            
            if not name:
                name = desc if desc and '星期' not in desc else None
                if name:
                    name = name.replace('中華民國', '').replace('國慶日', '國慶').replace('開國紀念日', '元旦').replace('和平紀念日', '228').replace('紀念日', '')

            holidays.append({
                'date': date_val,
                'holiday_type': h_type,
                'name': name
            })
            
    return holidays
