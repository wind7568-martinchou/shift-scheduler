import streamlit as st
import pandas as pd
import sqlite3
import datetime
from database import get_connection, init_db
from scheduler import schedule_shifts

# --- Page Config ---
st.set_page_config(page_title="值班先休排班系統", layout="wide", page_icon="📅")

# --- Styling ---
st.markdown("""
<style>
    .reportview-container {
        background: #f0f2f6;
    }
    .main .block-container {
        padding-top: 2rem;
    }
    h1, h2, h3 {
        color: #1f2937;
        font-family: 'Inter', sans-serif;
    }
    div[data-testid="stSidebarNav"] {
        padding-top: 2rem;
    }
</style>
""", unsafe_allow_html=True)

# --- Init DB ---
init_db()

# --- Helpers ---
def load_users():
    conn = get_connection()
    df = pd.read_sql_query("SELECT * FROM Users", conn)
    conn.close()
    return df

def load_holidays(year):
    conn = get_connection()
    df = pd.read_sql_query(f"SELECT * FROM Holidays WHERE date LIKE '{year}-%'", conn)
    conn.close()
    return df

def load_schedule(year, month=None):
    conn = get_connection()
    query = """
    SELECT s.date as Shift_work_date, s.account as Account, s.shift_type, 
           l.leave_date as Date, l.note as Note, l.type as Type, l.misc_leave_hours as Misc_leave_hours
    FROM Shifts s
    LEFT JOIN Leaves l ON s.date = l.shift_date AND s.account = l.account
    WHERE s.date LIKE ?
    """
    param = f"{year}-{month:02d}-%" if month else f"{year}-%"
    df = pd.read_sql_query(query, conn, params=(param,))
    
    # Check LNY Leaves which do not have a shift date in 'YYYY-MM-DD' format but 'YYYY-LNY-X'
    if not month:
        lny_query = """
        SELECT shift_date as Shift_work_date, account as Account, 'lunar_new_year' as shift_type,
               leave_date as Date, note as Note, type as Type, misc_leave_hours as Misc_leave_hours
        FROM Leaves WHERE shift_date LIKE ?
        """
        lny_df = pd.read_sql_query(lny_query, conn, params=(f"{year}-LNY-%",))
        df = pd.concat([df, lny_df], ignore_index=True)
        
    conn.close()
    
    if not df.empty:
        df['Type'] = 'Shift_leave'
        df['Misc_leave_hours'] = ''
        # Filter necessary columns for export
        df_export = df[['Note', 'Date', 'Account', 'Type', 'Misc_leave_hours', 'Shift_work_date']]
        return df_export
    return pd.DataFrame(columns=['Note', 'Date', 'Account', 'Type', 'Misc_leave_hours', 'Shift_work_date'])


# --- UI Sidebar ---
st.sidebar.title("📅 排班系統導覽")
page = st.sidebar.radio("前往頁面", ["總覽與排班表", "人員管理", "假日設定", "系統操作與匯出"])

# --- Page: Overview ---
if page == "總覽與排班表":
    st.title("🗂️ 總覽與排班表")
    
    col1, col2 = st.columns(2)
    with col1:
        target_year = st.selectbox("選擇年份", [2026, 2027, 2028], index=1)
    with col2:
        target_month = st.selectbox("選擇月份", ["全年"] + list(range(1, 13)))
        
    month_val = None if target_month == "全年" else int(target_month)
    
    df_schedule = load_schedule(target_year, month_val)
    
    if df_schedule.empty:
        st.info("該區間目前尚無排班資料。請前往「系統操作」執行排班演算法。")
    else:
        st.dataframe(df_schedule, use_container_width=True)
        
        # User Filter
        users = df_schedule['Account'].unique()
        selected_user = st.selectbox("依人員篩選 (選填)", ["全部"] + list(users))
        if selected_user != "全部":
            st.dataframe(df_schedule[df_schedule['Account'] == selected_user], use_container_width=True)


# --- Page: User Management ---
elif page == "人員管理":
    st.title("👥 人員與群組管理")
    
    users_df = load_users()
    st.dataframe(users_df, use_container_width=True)
    
    st.subheader("新增人員")
    with st.form("add_user"):
        col1, col2 = st.columns(2)
        new_account = col1.text_input("帳號 (Account)")
        new_group = col2.selectbox("群組 (Group)", ["A", "B"])
        submit = st.form_submit_button("新增")
        if submit and new_account:
            conn = get_connection()
            c = conn.cursor()
            try:
                c.execute("INSERT INTO Users (account, group_name) VALUES (?, ?)", (new_account, new_group))
                conn.commit()
                st.success(f"已成功新增 {new_account}")
                st.rerun()
            except sqlite3.IntegrityError:
                st.error("帳號已存在！")
            finally:
                conn.close()

# --- Page: Holiday Settings ---
elif page == "假日設定":
    st.title("🏖️ 行事曆與假日設定")
    target_year = st.selectbox("設定年份", [2026, 2027, 2028], index=1)
    
    holidays_df = load_holidays(target_year)
    st.dataframe(holidays_df, use_container_width=True)
    
    st.subheader("新增假日")
    with st.form("add_holiday"):
        h_date = st.date_input("日期")
        h_type = st.selectbox("假日屬性", ["weekend", "long_weekend", "lunar_new_year", "single_day"])
        h_name = st.text_input("假日名稱 (選填)")
        submit = st.form_submit_button("新增")
        
        if submit:
            conn = get_connection()
            c = conn.cursor()
            try:
                c.execute("INSERT INTO Holidays (date, holiday_type, name) VALUES (?, ?, ?)", 
                          (h_date.strftime('%Y-%m-%d'), h_type, h_name))
                conn.commit()
                st.success("已成功新增假日")
                st.rerun()
            except sqlite3.IntegrityError:
                st.error("該日期已設定過假日！")
            finally:
                conn.close()

# --- Page: System Ops ---
elif page == "系統操作與匯出":
    st.title("⚙️ 系統操作")
    
    target_year = st.selectbox("操作年份", [2026, 2027, 2028], index=1)
    
    st.subheader("1. 執行排班演算法")
    st.write("點擊下方按鈕將根據資料庫內的假日與人員設定，重新生成全年度排班表。")
    if st.button("🚀 產生排班表", type="primary"):
        with st.spinner("演算法運算中..."):
            try:
                schedule_shifts(target_year)
                st.success(f"成功生成 {target_year} 年排班表！請至「總覽」檢視。")
            except Exception as e:
                st.error(f"執行失敗：{e}")
                
    st.subheader("2. 匯出 Excel / CSV")
    df_export = load_schedule(target_year)
    if not df_export.empty:
        csv = df_export.to_csv(index=False).encode('utf-8-sig')
        st.download_button(
            label="下載 CSV",
            data=csv,
            file_name=f"shift_schedule_{target_year}.csv",
            mime="text/csv"
        )
    else:
        st.info("尚無資料可匯出。")
