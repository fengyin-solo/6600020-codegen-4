from fastapi import APIRouter, HTTPException
from pydantic import BaseModel
from app.services.modbus_service import (
    read_registers,
    get_device_status,
    update_device_online_status,
    get_offline_traces,
    get_active_offline_traces,
)

router = APIRouter()

class ToggleOnlineRequest(BaseModel):
    online: bool

@router.get("/modbus/devices")
def list_devices():
    return get_device_status()

@router.get("/modbus/read/{device_id}/{address}/{count}")
def read_holding(device_id: str, address: int, count: int = 1):
    """Read holding registers from a Modbus device."""
    return read_registers(device_id, address, count)

@router.post("/modbus/write/{device_id}/{address}")
def write_register(device_id: str, address: int, value: int):
    return {"device_id": device_id, "address": address, "value": value, "status": "written"}

@router.post("/modbus/devices/{device_id}/toggle")
def toggle_device(device_id: str, request: ToggleOnlineRequest):
    """Toggle device online status and trigger offline tracking."""
    trace = update_device_online_status(device_id, request.online)
    if trace is None:
        device = next((d for d in get_device_status() if d["id"] == device_id), None)
        if device is None:
            raise HTTPException(status_code=404, detail="Device not found")
        return {"device_id": device_id, "online": request.online, "trace": None}
    return {"device_id": device_id, "online": request.online, "trace": trace}

@router.get("/modbus/offline-traces")
def list_offline_traces():
    """Get all offline trace records."""
    return get_offline_traces()

@router.get("/modbus/offline-traces/active")
def list_active_offline_traces():
    """Get currently active (unrecovered) offline traces."""
    return get_active_offline_traces()
