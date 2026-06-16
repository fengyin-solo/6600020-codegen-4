from pydantic import BaseModel
from typing import List, Optional
from datetime import datetime

class ModbusRegister(BaseModel):
    address: int
    name: str
    type: str
    value: float
    unit: str

class Device(BaseModel):
    id: str
    name: str
    ip: str
    port: int
    slave_id: int
    online: bool
    registers: List[ModbusRegister] = []

class MissedAlarm(BaseModel):
    id: str
    device_id: str
    register_name: str
    message: str
    level: str
    expected_timestamp: datetime

class OfflineTrace(BaseModel):
    id: str
    device_id: str
    device_name: str
    offline_time: datetime
    recover_time: Optional[datetime] = None
    duration_seconds: Optional[int] = None
    missed_alarms: List[MissedAlarm] = []
    is_recovered: bool = False
