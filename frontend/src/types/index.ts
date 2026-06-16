export interface ModbusRegister {
  address: number
  name: string
  type: 'coil' | 'discrete' | 'holding' | 'input'
  value: number | boolean
  unit: string
  updatedAt: number
}

export interface Device {
  id: string
  name: string
  ip: string
  port: number
  slaveId: number
  online: boolean
  registers: ModbusRegister[]
}

export interface Alarm {
  id: string
  deviceId: string
  register: string
  message: string
  level: 'info' | 'warning' | 'critical'
  timestamp: number
  acknowledged: boolean
}

export interface MissedAlarm {
  id: string
  deviceId: string
  registerName: string
  message: string
  level: 'info' | 'warning' | 'critical'
  expectedTimestamp: number
}

export interface OfflineTrace {
  id: string
  deviceId: string
  deviceName: string
  offlineTime: number
  recoverTime: number | null
  durationSeconds: number | null
  missedAlarms: MissedAlarm[]
  isRecovered: boolean
}
