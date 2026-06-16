<template>
  <div class="flex h-screen">
    <!-- Sidebar -->
    <div class="w-64 bg-gray-900 p-4 flex flex-col gap-3 border-r border-gray-800 overflow-y-auto">
      <h1 class="text-lg font-bold text-orange-400">Modbus 工业监控</h1>
      <div class="flex gap-2">
        <button @click="startPoll" :disabled="store.isPolling" class="flex-1 bg-green-700 py-1.5 rounded text-xs hover:bg-green-600 disabled:opacity-50">
          {{ store.isPolling ? '采集中...' : '开始采集' }}
        </button>
        <button @click="stopPoll" :disabled="!store.isPolling" class="flex-1 bg-red-700 py-1.5 rounded text-xs hover:bg-red-600 disabled:opacity-50">
          停止
        </button>
      </div>
      <div>
        <label class="text-gray-400 text-xs">轮询间隔: {{ store.pollInterval }}ms</label>
        <input type="range" v-model.number="store.pollInterval" min="200" max="5000" step="100" class="w-full" />
      </div>

      <h3 class="text-gray-400 text-xs mt-2">设备列表 <span class="text-gray-600">(点击切换在线状态)</span></h3>
      <div v-for="d in store.devices" :key="d.id"
        class="bg-gray-800 rounded p-2 cursor-pointer text-sm transition-all hover:bg-gray-750"
        :class="store.selectedDevice?.id === d.id ? 'ring-1 ring-orange-500' : ''">
        <div class="flex justify-between items-center">
          <span @click.stop="store.selectedDevice = d" class="flex-1">{{ d.name }}</span>
          <button @click.stop="store.toggleDevice(d.id)" class="ml-2 px-2 py-0.5 rounded text-xs"
            :class="d.online ? 'bg-green-700 hover:bg-green-600' : 'bg-red-700 hover:bg-red-600'">
            {{ d.online ? '在线' : '离线' }}
          </button>
        </div>
        <div class="text-xs text-gray-500 mt-1">{{ d.ip }}:{{ d.port }} [{{ d.slaveId }}]</div>
        <div v-if="store.activeOfflineTraces[d.id]" class="text-xs text-orange-400 mt-1">
          已离线 {{ formatDuration(Date.now() - store.activeOfflineTraces[d.id].offlineTime) }}
        </div>
      </div>

      <div v-if="store.criticalAlarms.length" class="bg-red-900/50 rounded p-2 mt-2">
        <h4 class="text-red-400 text-xs font-bold">⚠ 严重告警 {{ store.criticalAlarms.length }}</h4>
        <div v-for="a in store.criticalAlarms.slice(0, 3)" :key="a.id" class="text-xs text-red-300 mt-1 truncate">
          {{ a.message }}
        </div>
      </div>

      <div v-if="store.activeOfflineCount > 0" class="bg-orange-900/40 rounded p-2 mt-2">
        <h4 class="text-orange-400 text-xs font-bold">📡 当前离线设备: {{ store.activeOfflineCount }}</h4>
      </div>

      <div class="text-xs text-gray-600 mt-auto">
        在线: {{ store.onlineDevices.length }}/{{ store.devices.length }}
        <span v-if="store.totalMissedCriticalAlarms > 0" class="text-red-500 ml-2">
          遗漏严重告警: {{ store.totalMissedCriticalAlarms }}
        </span>
      </div>
    </div>

    <!-- Main Dashboard -->
    <div class="flex-1 flex flex-col gap-3 p-4 overflow-y-auto">
      <!-- Register Gauges -->
      <div class="grid grid-cols-4 gap-3">
        <template v-for="d in store.devices" :key="d.id">
          <div v-for="r in d.registers" :key="`${d.id}-${r.address}`"
            class="bg-gray-900 rounded-xl p-3">
            <div class="text-xs text-gray-400">{{ d.name }}</div>
            <div class="text-2xl font-bold" :class="d.online ? 'text-orange-400' : 'text-gray-600'">
              {{ typeof r.value === 'number' ? r.value.toFixed(r.value > 100 ? 0 : 1) : r.value ? 'ON' : 'OFF' }}
            </div>
            <div class="text-xs text-gray-500">{{ r.name }} {{ r.unit }}</div>
          </div>
        </template>
      </div>

      <!-- Chart -->
      <div class="bg-gray-900 rounded-xl p-3 flex-1 min-h-64">
        <h3 class="text-sm text-gray-400 mb-2">
          实时趋势 — {{ store.selectedDevice?.name || '选择设备' }}
        </h3>
        <TrendChart />
      </div>

      <!-- Offline Trace Panel -->
      <div class="bg-gray-900 rounded-xl p-3">
        <div class="flex justify-between items-center mb-2">
          <h3 class="text-sm text-gray-400">
            📋 离线追踪记录
            <span v-if="store.offlineTraces.length > 0" class="ml-2 text-gray-500">
              (共 {{ store.offlineTraces.length }} 条)
            </span>
          </h3>
          <button v-if="store.offlineTraces.length > 0"
            @click="store.clearOfflineTraces()"
            class="text-xs text-gray-500 hover:text-gray-300">
            清空记录
          </button>
        </div>
        <div v-if="store.offlineTraces.length === 0" class="text-xs text-gray-600 text-center py-4">
          暂无离线追踪记录
        </div>
        <div v-else class="space-y-2 max-h-72 overflow-y-auto">
          <div v-for="trace in store.offlineTraces" :key="trace.id"
            class="bg-gray-800 rounded p-3 text-xs"
            :class="{ 'border-l-4 border-orange-500': !trace.isRecovered, 'border-l-4 border-green-500': trace.isRecovered }">
            <div class="flex justify-between items-center mb-1">
              <span class="font-bold" :class="trace.isRecovered ? 'text-green-400' : 'text-orange-400'">
                {{ trace.deviceName }}
                <span class="ml-2 text-xs" :class="trace.isRecovered ? 'text-green-500' : 'text-orange-500'">
                  {{ trace.isRecovered ? '[已恢复]' : '[离线中]' }}
                </span>
              </span>
              <span class="text-gray-500">
                {{ trace.isRecovered && trace.durationSeconds ? `时长: ${formatDuration(trace.durationSeconds * 1000)}` : '' }}
              </span>
            </div>
            <div class="text-gray-400 space-y-0.5">
              <div>掉线开始: {{ formatTime(trace.offlineTime) }}</div>
              <div v-if="trace.recoverTime">恢复时间: {{ formatTime(trace.recoverTime) }}</div>
            </div>
            <div v-if="trace.missedAlarms.length > 0" class="mt-2 pt-2 border-t border-gray-700">
              <div class="text-yellow-400 font-bold mb-1">
                ⚠ 期间可能遗漏的关键告警 ({{ trace.missedAlarms.length }} 条):
              </div>
              <div v-for="ma in trace.missedAlarms" :key="ma.id"
                class="flex justify-between bg-gray-900 rounded px-2 py-1 mt-1"
                :class="{ 'border-l-2 border-red-500': ma.level === 'critical', 'border-l-2 border-yellow-500': ma.level === 'warning' }">
                <span :class="ma.level === 'critical' ? 'text-red-400' : 'text-yellow-400'">
                  [{{ ma.level === 'critical' ? '严重' : '警告' }}] {{ ma.message }}
                </span>
                <span class="text-gray-500 ml-2">{{ formatTime(ma.expectedTimestamp) }}</span>
              </div>
            </div>
            <div v-else-if="trace.isRecovered" class="mt-2 text-gray-500">
              ✓ 离线期间未检测到遗漏告警
            </div>
          </div>
        </div>
      </div>

      <!-- Alarm List -->
      <div class="bg-gray-900 rounded-xl p-3 max-h-48 overflow-y-auto">
        <h3 class="text-sm text-gray-400 mb-2">告警记录</h3>
        <div v-if="store.alarms.length === 0" class="text-xs text-gray-600 text-center py-2">
          暂无告警
        </div>
        <div v-for="a in store.alarms.slice(0, 10)" :key="a.id"
          class="flex justify-between text-xs bg-gray-800 rounded p-2 mb-1"
          :class="{ 'border-l-4 border-red-500': a.level === 'critical', 'border-l-4 border-yellow-500': a.level === 'warning', 'opacity-50': a.acknowledged }">
          <span>{{ a.message }}</span>
          <div class="flex gap-2 items-center">
            <span class="text-gray-500">{{ formatTime(a.timestamp) }}</span>
            <button v-if="!a.acknowledged" @click="store.acknowledgeAlarm(a.id)" class="text-blue-400 hover:underline">确认</button>
            <span v-else class="text-gray-600">已确认</span>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script setup lang="ts">
import { onMounted, onUnmounted } from 'vue'
import { useModbusStore } from './store/modbus'
import TrendChart from './components/TrendChart.vue'

const store = useModbusStore()
let timer: number | null = null

function startPoll() {
  store.isPolling = true
  timer = window.setInterval(() => store.simulatePoll(), store.pollInterval)
}

function stopPoll() {
  store.isPolling = false
  if (timer) { clearInterval(timer); timer = null }
}

function formatTime(ts: number): string {
  return new Date(ts).toLocaleString('zh-CN', {
    month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit'
  })
}

function formatDuration(ms: number): string {
  const totalSec = Math.floor(ms / 1000)
  const h = Math.floor(totalSec / 3600)
  const m = Math.floor((totalSec % 3600) / 60)
  const s = totalSec % 60
  if (h > 0) return `${h}h${m}m${s}s`
  if (m > 0) return `${m}m${s}s`
  return `${s}s`
}

onMounted(() => store.initMockDevices())
onUnmounted(() => stopPoll())
</script>
