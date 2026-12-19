import { contextBridge, ipcRenderer } from 'electron'
import type { Bridge } from '../shared'

const bridge: Bridge = {
  history: () => ipcRenderer.invoke('history'),
  deleteChat: (id) => ipcRenderer.invoke('delete-chat', id),
  settings: () => ipcRenderer.invoke('settings'),
  key: (value, gateway) => ipcRenderer.invoke('key', value, gateway),
  clear: () => ipcRenderer.send('clear'),
  clearMarker: () => ipcRenderer.send('clear-marker'),
  clip: (samples) => ipcRenderer.invoke('clip', samples),
  cancelClip: () => ipcRenderer.send('clip-cancel'),
  openLive: (language) => ipcRenderer.invoke('live-open', language),
  audio: (samples) => ipcRenderer.send('audio', samples),
  closeLive: () => ipcRenderer.send('live-close'),
  audioActive: (active) => ipcRenderer.send('audio-active', active),
  onStopKey(callback) {
    const listener = (_event: unknown, key: string) => callback(key)
    ipcRenderer.on('stop-key', listener)
    return () => {
      ipcRenderer.off('stop-key', listener)
    }
  },
  onHalt(callback) {
    ipcRenderer.on('halt', callback)
    return () => {
      ipcRenderer.off('halt', callback)
    }
  },
  onLive(callback) {
    const listener = (_event: unknown, update: Parameters<typeof callback>[0]) => callback(update)
    ipcRenderer.on('live', listener)
    return () => {
      ipcRenderer.off('live', listener)
    }
  },
  desktop: () => ipcRenderer.invoke('desktop'),
  resize: (height) => ipcRenderer.send('resize', height),
  hide: () => ipcRenderer.send('hide'),
  quit: () => ipcRenderer.send('quit'),
  start: (request) => ipcRenderer.invoke('start', request),
  stop: () => ipcRenderer.send('stop'),
  speech: (samples, language) => ipcRenderer.invoke('speech', samples, language),
  cancelSpeech: () => ipcRenderer.send('cancelSpeech'),
  onProgress(callback) {
    const listener = (_event: unknown, update: Parameters<typeof callback>[0]) => callback(update)
    ipcRenderer.on('progress', listener)
    return () => {
      ipcRenderer.off('progress', listener)
    }
  },
  onFocus(callback) {
    ipcRenderer.on('focus-input', callback)
    return () => {
      ipcRenderer.off('focus-input', callback)
    }
  },
}
contextBridge.exposeInMainWorld('glide', bridge)
