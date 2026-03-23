from fastapi import FastAPI, HTTPException, BackgroundTasks, Query
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import Response, FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel
import sqlite3
import pandas as pd
from typing import List, Optional
from database import get_connection, init_db
from scheduler import schedule_shifts
from taiwan_calendar import fetch_taiwan_holidays
import os

app = FastAPI(title="Shift Scheduler API")

# Setup CORS to allow React frontend (default vite port is 5173)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"], # In production, restrict this
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Initialize Database on startup
@app.on_event("startup")
def startup_event():
    init_db()

# --- Schemas ---
class UserBase(BaseModel):
    account: str
    group_name: str

class User(UserBase):
    id: int
    is_active: bool

class HolidayBase(BaseModel):
    date: str
    holiday_type: str
    name: Optional[str] = None

class Holiday(HolidayBase):
    id: int

class ScheduleGenerateRequest(BaseModel):
    year: int

class ImportHolidaysRequest(BaseModel):
    year: int

class ShiftUpdateRequest(BaseModel):
    account: str
    shift_date: str
    new_account: str
    shift_type: str

class EventCreateRequest(BaseModel):
    account: str
    shift_date: str
    leave_date: str
    shift_type: str
    note: Optional[str] = "手動新增"

class EventDeleteRequest(BaseModel):
    account: str
    shift_date: str

class SubmitFormRequest(BaseModel):
    account: str
    shift_date: str

class SettingsUpdateRequest(BaseModel):
    max_leave_per_group_per_day: int
    lny_leave_days: int
    lny_leave_weekday: int
    long_holiday_leave_weekday: int
    long_holiday_spread_months: int
    weekend_leave_weekday: int

# --- API Endpoints ---

@app.get("/api/users", response_model=List[User])
def get_users():
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    c = conn.cursor()
    c.execute("SELECT * FROM Users")
    users = [dict(row) for row in c.fetchall()]
    conn.close()
    return users

@app.post("/api/users", response_model=User)
def add_user(user: UserBase):
    conn = get_connection()
    c = conn.cursor()
    try:
        c.execute("INSERT INTO Users (account, group_name) VALUES (?, ?)", (user.account, user.group_name))
        conn.commit()
        user_id = c.lastrowid
        return {**user.dict(), "id": user_id, "is_active": True}
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="User account already exists")
    finally:
        conn.close()

@app.delete("/api/users/{account}")
def delete_user(account: str):
    conn = get_connection()
    c = conn.cursor()
    c.execute("DELETE FROM Users WHERE account = ?")
    conn.commit()
    conn.close()
    return {"message": f"User {account} deleted"}

@app.get("/api/settings")
def get_settings():
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    c = conn.cursor()
    c.execute("SELECT * FROM Settings")
    settings = {row['key']: row['value'] for row in c.fetchall()}
    conn.close()
    
    return {
        "max_leave_per_group_per_day": int(settings.get("max_leave_per_group_per_day", 1)),
        "lny_leave_days": int(settings.get("lny_leave_days", 2)),
        "lny_leave_weekday": int(settings.get("lny_leave_weekday", 3)),
        "long_holiday_leave_weekday": int(settings.get("long_holiday_leave_weekday", 3)),
        "long_holiday_spread_months": int(settings.get("long_holiday_spread_months", 2)),
        "weekend_leave_weekday": int(settings.get("weekend_leave_weekday", 4))
    }

@app.put("/api/settings")
def update_settings(req: SettingsUpdateRequest):
    conn = get_connection()
    c = conn.cursor()
    req_dict = req.dict()
    for key, value in req_dict.items():
        c.execute("INSERT OR REPLACE INTO Settings (key, value) VALUES (?, ?)", (key, str(value)))
    conn.commit()
    conn.close()
    return {"message": "Settings updated successfully"}

@app.get("/api/holidays", response_model=List[Holiday])
def get_holidays(year: int = Query(..., description="Year to fetch holidays for, e.g. 2026")):
    conn = get_connection()
    conn.row_factory = sqlite3.Row
    c = conn.cursor()
    c.execute(f"SELECT * FROM Holidays WHERE date LIKE '{year}-%'")
    holidays = [dict(row) for row in c.fetchall()]
    conn.close()
    return holidays

@app.post("/api/holidays", response_model=Holiday)
def add_holiday(holiday: HolidayBase):
    conn = get_connection()
    c = conn.cursor()
    try:
        c.execute("INSERT INTO Holidays (date, holiday_type, name) VALUES (?, ?, ?)", 
                  (holiday.date, holiday.holiday_type, holiday.name))
        conn.commit()
        holiday_id = c.lastrowid
        return {**holiday.dict(), "id": holiday_id}
    except sqlite3.IntegrityError:
        conn.close()
        raise HTTPException(status_code=400, detail="Holiday date already exists")
    finally:
        conn.close()
        
@app.delete("/api/holidays/{holiday_id}")
def delete_holiday(holiday_id: int):
    conn = get_connection()
    c = conn.cursor()
    c.execute("DELETE FROM Holidays WHERE id = ?", (holiday_id,))
    conn.commit()
    conn.close()
    return {"message": f"Holiday {holiday_id} deleted"}

@app.post("/api/holidays/import")
def import_holidays(req: ImportHolidaysRequest):
    holidays = fetch_taiwan_holidays(req.year)
    if not holidays:
        raise HTTPException(status_code=400, detail=f"No holiday data found for {req.year}. Check JSON source.")
        
    conn = get_connection()
    c = conn.cursor()
    
    # Optional: Clear existing holidays for that year to avoid duplicates / conflicts
    # c.execute("DELETE FROM Holidays WHERE date LIKE ?", (f"{req.year}-%",))
    
    imported_count = 0
    for h in holidays:
        try:
            c.execute("INSERT OR REPLACE INTO Holidays (date, holiday_type, name) VALUES (?, ?, ?)", 
                      (h['date'], h['holiday_type'], h['name']))
            imported_count += 1
        except Exception as e:
            print(f"Error importing {h['date']}: {e}")
            continue
            
    conn.commit()
    conn.close()
    return {"message": f"Successfully imported {imported_count} holidays for {req.year}"}

@app.get("/api/schedule")
def get_schedule(year: int, month: Optional[int] = None):
    conn = get_connection()
    param = f"{year}-{month:02d}-%" if month else f"{year}-%"
    
    query = """
    SELECT s.date as Shift_work_date, s.account as Account, s.shift_type, 
           l.leave_date as Date, l.note as Note, l.type as Type, l.misc_leave_hours as Misc_leave_hours,
           l.form_submitted as Form_submitted
    FROM Shifts s
    LEFT JOIN Leaves l ON s.date = l.shift_date AND s.account = l.account
    WHERE s.date LIKE ? AND l.leave_date IS NOT NULL
    """
    df = pd.read_sql_query(query, conn, params=(param,))
    
    conn.close()
    
    if not df.empty:
        df['Type'] = 'Shift_leave'
        df['Misc_leave_hours'] = ''
        # We also want to return shift_type for frontend display purposes (it's not exported)
        # Note: CSV export only needs specific columns, but API can return more
        df['Form_submitted'] = df['Form_submitted'].fillna(0).astype(bool)
        df = df.fillna('')
        return df.to_dict(orient="records")
    return []

@app.post("/api/schedule/generate")
def generate_schedule(req: ScheduleGenerateRequest):
    try:
        schedule_shifts(req.year)
        return {"message": "Schedule generated successfully"}
    except ValueError as ve:
        raise HTTPException(status_code=400, detail=str(ve))
    except Exception as e:
        raise HTTPException(status_code=500, detail=f"Internal Server Error: {str(e)}")

@app.delete("/api/schedule/clear")
def clear_schedule(year: int):
    conn = get_connection()
    c = conn.cursor()
    try:
        c.execute("DELETE FROM Shifts WHERE date LIKE ?", (f"{year}-%",))
        c.execute("DELETE FROM Leaves WHERE shift_date LIKE ? OR shift_date LIKE ?", (f"{year}-%", f"{year}-LNY-%"))
        conn.commit()
        return {"message": f"Successfully cleared schedule for {year}"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to clear schedule: {str(e)}")
    finally:
        conn.close()

@app.put("/api/schedule/shift")
def update_shift(req: ShiftUpdateRequest):
    conn = get_connection()
    c = conn.cursor()
    try:
        # Check if the shift exists
        c.execute("SELECT * FROM Shifts WHERE date = ? AND account = ?", (req.shift_date, req.account))
        if not c.fetchone():
            raise HTTPException(status_code=404, detail="Shift not found")
            
        # Check if the new account user exists
        c.execute("SELECT * FROM Users WHERE account = ?", (req.new_account,))
        if not c.fetchone():
            raise HTTPException(status_code=400, detail="New account user does not exist")
            
        # Update shift account
        c.execute("UPDATE Shifts SET account = ? WHERE date = ? AND account = ?", 
                  (req.new_account, req.shift_date, req.account))
                  
        # Update the associated Leave account as well (if any)
        c.execute("UPDATE Leaves SET account = ? WHERE shift_date = ? AND account = ?",
                  (req.new_account, req.shift_date, req.account))
                  
        conn.commit()
        return {"message": "Shift updated successfully"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to update shift: {str(e)}")
    finally:
        conn.close()

@app.post("/api/schedule/event")
def create_event(req: EventCreateRequest):
    conn = get_connection()
    c = conn.cursor()
    try:
        # Check if user exists
        c.execute("SELECT * FROM Users WHERE account = ?", (req.account,))
        if not c.fetchone():
            raise HTTPException(status_code=400, detail="Account user does not exist")
            
        c.execute("INSERT OR REPLACE INTO Shifts (date, account, shift_type) VALUES (?, ?, ?)", 
                  (req.shift_date, req.account, req.shift_type))
                  
        c.execute('''
            INSERT OR REPLACE INTO Leaves (account, shift_date, leave_date, note) 
            VALUES (?, ?, ?, ?)
        ''', (req.account, req.shift_date, req.leave_date, req.note))
        
        conn.commit()
        return {"message": "Event created successfully"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to create event: {str(e)}")
    finally:
        conn.close()

@app.delete("/api/schedule/event")
def delete_event(req: EventDeleteRequest):
    conn = get_connection()
    c = conn.cursor()
    try:
        c.execute("DELETE FROM Shifts WHERE date = ? AND account = ?", (req.shift_date, req.account))
        c.execute("DELETE FROM Leaves WHERE shift_date = ? AND account = ?", (req.shift_date, req.account))
        conn.commit()
        return {"message": "Event deleted successfully"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to delete event: {str(e)}")
    finally:
        conn.close()

@app.put("/api/schedule/submit_form")
def submit_form(req: SubmitFormRequest):
    conn = get_connection()
    c = conn.cursor()
    try:
        c.execute("UPDATE Leaves SET form_submitted = 1 WHERE shift_date = ? AND account = ?", 
                  (req.shift_date, req.account))
        conn.commit()
        return {"message": "Form status updated successfully"}
    except Exception as e:
        conn.rollback()
        raise HTTPException(status_code=500, detail=f"Failed to update form status: {str(e)}")
    finally:
        conn.close()

@app.get("/api/schedule/export")
def export_schedule(year: int):
    conn = get_connection()
    param = f"{year}-%"
    query = """
    SELECT s.date as Shift_work_date, s.account as Account, s.shift_type, 
           l.leave_date as Date, l.note as Note, l.type as Type, l.misc_leave_hours as Misc_leave_hours
    FROM Shifts s
    LEFT JOIN Leaves l ON s.date = l.shift_date AND s.account = l.account
    WHERE s.date LIKE ? AND l.leave_date IS NOT NULL
    """
    df = pd.read_sql_query(query, conn, params=(param,))
    conn.close()
    
    if df.empty:
        raise HTTPException(status_code=404, detail="No schedule found to export")
        
    df['Type'] = 'Shift_leave'
    df['Misc_leave_hours'] = ''
    df_export = df[['Note', 'Date', 'Account', 'Type', 'Misc_leave_hours', 'Shift_work_date']]
    csv_data = df_export.to_csv(index=False).encode('utf-8-sig')
    
    return Response(content=csv_data, media_type="text/csv", headers={
        "Content-Disposition": f"attachment; filename=shift_schedule_{year}.csv"
    })

# Serve React frontend static files (for Docker deployment)
_frontend_dist = os.path.join(os.path.dirname(__file__), 'frontend', 'dist')
if os.path.isdir(_frontend_dist):
    app.mount('/assets', StaticFiles(directory=os.path.join(_frontend_dist, 'assets')), name='assets')

    @app.get('/{full_path:path}', include_in_schema=False)
    def serve_spa(full_path: str):
        """Catch-all: serve index.html for all non-API paths (SPA routing)."""
        return FileResponse(os.path.join(_frontend_dist, 'index.html'))

# Run local test using: uvicorn main:app --reload
