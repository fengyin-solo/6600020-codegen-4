"""Modbus service with mock data (replace with pymodbus for production)."""
import random
import uuid
from typing import List, Dict, Any, Optional
from datetime import datetime, timedelta

MOCK_DEVICES = [
    {"id": "dev1", "name": "温湿度传感器-A区", "ip": "192.168.1.101", "port": 502, "slave_id": 1, "online": True},
    {"id": "dev2", "name": "压力变送器-B区", "ip": "192.168.1.102", "port": 502, "slave_id": 2, "online": True},
    {"id": "dev3", "name": "电机控制器-C区", "ip": "192.168.1.103", "port": 502, "slave_id": 3, "online": False},
    {"id": "dev4", "name": "流量计-D区", "ip": "192.168.1.104", "port": 502, "slave_id": 4, "online": True},
]

CRITICAL_REGISTERS = {
    "dev1": [{"name": "温度", "threshold": 28, "level": "warning"}, {"name": "湿度", "threshold": 80, "level": "warning"}],
    "dev2": [{"name": "管道压力", "threshold": 5.0, "level": "critical"}],
    "dev3": [{"name": "电流", "threshold": 20, "level": "critical"}],
    "dev4": [{"name": "瞬时流量", "threshold": 200, "level": "warning"}],
}

_last_online_status: Dict[str, bool] = {d["id"]: d["online"] for d in MOCK_DEVICES}
_offline_traces: List[Dict[str, Any]] = []
_active_offline_traces: Dict[str, Dict[str, Any]] = {}

if MOCK_DEVICES[2]["online"] is False:
    _offline_time = datetime.now() - timedelta(minutes=15)
    _trace = {
        "id": str(uuid.uuid4()),
        "device_id": "dev3",
        "device_name": "电机控制器-C区",
        "offline_time": _offline_time,
        "recover_time": None,
        "duration_seconds": None,
        "missed_alarms": [],
        "is_recovered": False,
    }
    _active_offline_traces["dev3"] = _trace
    _offline_traces.append(_trace)

def get_device_status() -> List[Dict[str, Any]]:
    return MOCK_DEVICES

def read_registers(device_id: str, address: int, count: int) -> Dict[str, Any]:
    """Read registers via pymodbus (mock implementation)."""
    values = [round(random.uniform(0, 100), 2) for _ in range(count)]
    return {"device_id": device_id, "address": address, "values": values}

def _generate_missed_alarms(device_id: str, device_name: str, offline_time: datetime, recover_time: datetime) -> List[Dict[str, Any]]:
    missed = []
    registers = CRITICAL_REGISTERS.get(device_id, [])
    duration = (recover_time - offline_time).total_seconds()
    check_points = max(1, int(duration / 60))
    for reg in registers:
        for i in range(check_points):
            if random.random() < 0.3:
                ts = offline_time + timedelta(seconds=(i + 1) * duration / (check_points + 1))
                level = reg["level"]
                missed.append({
                    "id": str(uuid.uuid4()),
                    "device_id": device_id,
                    "register_name": reg["name"],
                    "message": f"{device_name} {reg['name']}可能超限(离线期间)",
                    "level": level,
                    "expected_timestamp": ts,
                })
    return missed

def update_device_online_status(device_id: str, online: bool) -> Optional[Dict[str, Any]]:
    global _last_online_status
    device = next((d for d in MOCK_DEVICES if d["id"] == device_id), None)
    if not device:
        return None
    device["online"] = online
    was_online = _last_online_status.get(device_id, True)
    _last_online_status[device_id] = online

    if was_online and not online:
        trace = {
            "id": str(uuid.uuid4()),
            "device_id": device_id,
            "device_name": device["name"],
            "offline_time": datetime.now(),
            "recover_time": None,
            "duration_seconds": None,
            "missed_alarms": [],
            "is_recovered": False,
        }
        _active_offline_traces[device_id] = trace
        _offline_traces.insert(0, trace)
        return trace
    elif not was_online and online:
        trace = _active_offline_traces.pop(device_id, None)
        if trace:
            recover_time = datetime.now()
            duration = int((recover_time - trace["offline_time"]).total_seconds())
            trace["recover_time"] = recover_time
            trace["duration_seconds"] = duration
            trace["is_recovered"] = True
            trace["missed_alarms"] = _generate_missed_alarms(
                device_id, device["name"], trace["offline_time"], recover_time
            )
        return trace
    return None

def get_offline_traces() -> List[Dict[str, Any]]:
    return _offline_traces

def get_active_offline_traces() -> List[Dict[str, Any]]:
    return list(_active_offline_traces.values())
