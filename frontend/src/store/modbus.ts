import { ref, computed } from 'vue'
import { defineStore } from 'pinia'
import type { Device, Alarm, ModbusRegister, OfflineTrace, MissedAlarm } from '../types'

const CRITICAL_REGISTERS: Record<string, { name: string; threshold: number; level: 'warning' | 'critical' }[]> = {
  dev1: [{ name: '温度', threshold: 28, level: 'warning' }, { name: '湿度', threshold: 80, level: 'warning' }],
  dev2: [{ name: '管道压力', threshold: 5.0, level: 'critical' }],
  dev3: [{ name: '电流', threshold: 20, level: 'critical' }],
  dev4: [{ name: '瞬时流量', threshold: 200, level: 'warning' }],
}

function generateId(): string {
  return `t_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`
}

function generateMissedAlarms(device: Device, offlineTime: number, recoverTime: number): MissedAlarm[] {
  const missed: MissedAlarm[] = []
  const registers = CRITICAL_REGISTERS[device.id] || []
  const duration = (recoverTime - offlineTime) / 1000
  const checkPoints = Math.max(1, Math.floor(duration / 60))
  for (const reg of registers) {
    for (let i = 0; i < checkPoints; i++) {
      if (Math.random() < 0.3) {
        const ts = offlineTime + ((i + 1) * duration * 1000) / (checkPoints + 1)
        missed.push({
          id: generateId(),
          deviceId: device.id,
          registerName: reg.name,
          message: `${device.name} ${reg.name}可能超限(离线期间)`,
          level: reg.level,
          expectedTimestamp: Math.floor(ts),
        })
      }
    }
  }
  return missed
}

export const useModbusStore = defineStore('modbus', () => {
  const devices = ref<Device[]>([])
  const alarms = ref<Alarm[]>([])
  const offlineTraces = ref<OfflineTrace[]>([])
  const activeOfflineTraces = ref<Record<string, OfflineTrace>>({})
  const historyData = ref<Record<string, { time: number[]; values: number[] }>>({})
  const isPolling = ref(false)
  const pollInterval = ref(1000)
  const selectedDevice = ref<Device | null>(null)

  const criticalAlarms = computed(() => alarms.value.filter(a => a.level === 'critical' && !a.acknowledged))
  const onlineDevices = computed(() => devices.value.filter(d => d.online))
  const activeOfflineCount = computed(() => Object.keys(activeOfflineTraces.value).length)
  const totalMissedCriticalAlarms = computed(() => {
    return offlineTraces.value.reduce((sum, t) => {
      return sum + t.missedAlarms.filter(a => a.level === 'critical').length
    }, 0)
  })

  function initMockDevices() {
    devices.value = [
      {
        id: 'dev1', name: '温湿度传感器-A区', ip: '192.168.1.101', port: 502, slaveId: 1, online: true,
        registers: [
          { address: 0, name: '温度', type: 'holding', value: 25.6, unit: '°C', updatedAt: Date.now() },
          { address: 1, name: '湿度', type: 'holding', value: 62.3, unit: '%RH', updatedAt: Date.now() },
          { address: 2, name: '露点', type: 'holding', value: 17.8, unit: '°C', updatedAt: Date.now() },
        ]
      },
      {
        id: 'dev2', name: '压力变送器-B区', ip: '192.168.1.102', port: 502, slaveId: 2, online: true,
        registers: [
          { address: 0, name: '管道压力', type: 'holding', value: 3.45, unit: 'MPa', updatedAt: Date.now() },
          { address: 1, name: '差压', type: 'holding', value: 0.12, unit: 'kPa', updatedAt: Date.now() },
        ]
      },
      {
        id: 'dev3', name: '电机控制器-C区', ip: '192.168.1.103', port: 502, slaveId: 3, online: false,
        registers: [
          { address: 0, name: '转速', type: 'holding', value: 1480, unit: 'RPM', updatedAt: Date.now() },
          { address: 1, name: '电流', type: 'holding', value: 12.5, unit: 'A', updatedAt: Date.now() },
          { address: 2, name: '运行状态', type: 'coil', value: true, unit: '', updatedAt: Date.now() },
        ]
      },
      {
        id: 'dev4', name: '流量计-D区', ip: '192.168.1.104', port: 502, slaveId: 4, online: true,
        registers: [
          { address: 0, name: '瞬时流量', type: 'holding', value: 156.7, unit: 'L/min', updatedAt: Date.now() },
          { address: 1, name: '累计流量', type: 'holding', value: 98234, unit: 'L', updatedAt: Date.now() },
        ]
      },
    ]
    selectedDevice.value = devices.value[0]

    const offlineDev = devices.value.find(d => d.id === 'dev3')
    if (offlineDev && !offlineDev.online) {
      const offlineTime = Date.now() - 15 * 60 * 1000
      const trace: OfflineTrace = {
        id: generateId(),
        deviceId: offlineDev.id,
        deviceName: offlineDev.name,
        offlineTime,
        recoverTime: null,
        durationSeconds: null,
        missedAlarms: [],
        isRecovered: false,
      }
      activeOfflineTraces.value[offlineDev.id] = trace
      offlineTraces.value.unshift(trace)
    }
  }

  function simulatePoll() {
    for (const dev of devices.value) {
      if (!dev.online) continue
      for (const reg of dev.registers) {
        if (typeof reg.value === 'number') {
          const noise = (Math.random() - 0.5) * reg.value * 0.02
          reg.value = Math.round((reg.value + noise) * 100) / 100
          reg.updatedAt = Date.now()
          const key = `${dev.id}_${reg.address}`
          if (!historyData.value[key]) historyData.value[key] = { time: [], values: [] }
          historyData.value[key].time.push(Date.now())
          historyData.value[key].values.push(reg.value)
          if (historyData.value[key].time.length > 100) {
            historyData.value[key].time.shift()
            historyData.value[key].values.shift()
          }
          if (reg.name === '温度' && reg.value > 28) {
            alarms.value.unshift({
              id: `a_${Date.now()}`, deviceId: dev.id, register: reg.name,
              message: `${dev.name} ${reg.name}超限: ${reg.value}${reg.unit}`,
              level: reg.value > 30 ? 'critical' : 'warning',
              timestamp: Date.now(), acknowledged: false
            })
          }
        }
      }
    }
    if (alarms.value.length > 50) alarms.value = alarms.value.slice(0, 50)
  }

  function acknowledgeAlarm(id: string) {
    const a = alarms.value.find(a => a.id === id)
    if (a) a.acknowledged = true
  }

  function toggleDevice(id: string) {
    const d = devices.value.find(d => d.id === id)
    if (!d) return
    const wasOnline = d.online
    d.online = !d.online

    if (wasOnline && !d.online) {
      const trace: OfflineTrace = {
        id: generateId(),
        deviceId: d.id,
        deviceName: d.name,
        offlineTime: Date.now(),
        recoverTime: null,
        durationSeconds: null,
        missedAlarms: [],
        isRecovered: false,
      }
      activeOfflineTraces.value[d.id] = trace
      offlineTraces.value.unshift(trace)
    } else if (!wasOnline && d.online) {
      const trace = activeOfflineTraces.value[d.id]
      if (trace) {
        const recoverTime = Date.now()
        trace.recoverTime = recoverTime
        trace.durationSeconds = Math.floor((recoverTime - trace.offlineTime) / 1000)
        trace.isRecovered = true
        trace.missedAlarms = generateMissedAlarms(d, trace.offlineTime, recoverTime)
        delete activeOfflineTraces.value[d.id]
        if (trace.missedAlarms.length > 0) {
          alarms.value.unshift({
            id: `a_${Date.now()}_offline`,
            deviceId: d.id,
            register: '系统',
            message: `${d.name} 恢复在线，离线期间可能遗漏 ${trace.missedAlarms.length} 条告警`,
            level: trace.missedAlarms.some(a => a.level === 'critical') ? 'critical' : 'warning',
            timestamp: Date.now(),
            acknowledged: false,
          })
        }
      }
    }
  }

  function clearOfflineTraces() {
    offlineTraces.value = []
    activeOfflineTraces.value = {}
  }

  return {
    devices, alarms, offlineTraces, activeOfflineTraces, historyData,
    isPolling, pollInterval, selectedDevice,
    criticalAlarms, onlineDevices, activeOfflineCount, totalMissedCriticalAlarms,
    initMockDevices, simulatePoll, acknowledgeAlarm, toggleDevice, clearOfflineTraces
  }
})
